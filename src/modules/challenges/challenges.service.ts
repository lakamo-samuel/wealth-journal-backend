import { randomInt } from 'node:crypto';

import { Decimal } from 'decimal.js';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { challengeParticipants, challenges } from '../../database/schema/challenges.js';
import { users } from '../../database/schema/users.js';
import { createCurrencyConverter } from '../../domain/financial/exchange-rates.js';
import { calculateGoalProgress } from '../../domain/financial/money.js';
import { getAccountCurrency } from '../../utils/account.js';
import { todayUtc } from '../../utils/date.js';
import { HttpError } from '../../utils/http-error.js';
import { getWealthSummary } from '../wealth/wealth.service.js';
import type { CreateChallengeInput } from './challenges.schemas.js';

const maxParticipants = 2;
const maxOpenChallenges = 10;
// No 0/O or 1/I/L, so that a code read aloud or typed from a screenshot is not mistaken.
const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

type Challenge = typeof challenges.$inferSelect;

/*
 * Both people race to the same net worth, and the first to reach it wins.
 * Nothing about anyone's money is shared: the others only learn whether, and when, someone reached the goal.
 * With a shared target even a percentage would give a person's net worth away, so only your own is returned.
 */

export async function listChallenges(userId: string) {
  const rows = await db
    .select({ challenge: challenges })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(eq(challengeParticipants.userId, userId))
    .orderBy(challenges.endsOn);
  return Promise.all(rows.map(({ challenge }) => describeChallenge(challenge, userId)));
}

export async function getChallenge(userId: string, challengeId: string) {
  const [challenge] = await db.select().from(challenges).where(eq(challenges.id, challengeId)).limit(1);
  const described = challenge && (await describeChallenge(challenge, userId));
  // Someone who is not taking part learns nothing, not even that the challenge exists.
  if (!described?.participants.some((participant) => participant.isMe)) {
    throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'Challenge was not found');
  }
  return described;
}

export async function createChallenge(userId: string, input: CreateChallengeInput) {
  await requireRoomForAnotherChallenge(userId);
  const currency = await getAccountCurrency(userId);
  await requireGoalAhead(userId, input.targetAmount, currency);

  const id = await db.transaction(async (transaction) => {
    const [challenge] = await transaction
      .insert(challenges)
      .values({ ...input, currency, inviteCode: createInviteCode() })
      .returning({ id: challenges.id });
    await transaction.insert(challengeParticipants).values({ challengeId: challenge.id, userId });
    return challenge.id;
  });
  return getChallenge(userId, id);
}

/** What someone with the code agrees to by joining. */
export async function previewChallenge(userId: string, code: string) {
  const challenge = await findJoinable(code);
  const [host] = await loadParticipants(challenge.id);
  return {
    title: challenge.title,
    targetAmount: challenge.targetAmount,
    currency: challenge.currency,
    endsOn: challenge.endsOn,
    hostName: host?.displayName ?? null,
    alreadyJoined: host?.userId === userId,
  };
}

export async function joinChallenge(userId: string, code: string) {
  const challenge = await findJoinable(code);
  await requireRoomForAnotherChallenge(userId);
  await requireGoalAhead(userId, challenge.targetAmount, challenge.currency);

  await db.transaction(async (transaction) => {
    // Locks the challenge so that two people joining at once cannot both take the last place.
    await transaction.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, challenge.id)).for('update');
    const participants = await transaction.select().from(challengeParticipants).where(eq(challengeParticipants.challengeId, challenge.id));
    if (participants.some((participant) => participant.userId === userId)) {
      throw new HttpError(409, 'ALREADY_JOINED', 'You are already in this challenge');
    }
    if (participants.length >= maxParticipants) throw new HttpError(409, 'CHALLENGE_FULL', 'This challenge already has two people');
    if (participants.some((participant) => participant.reachedAt)) {
      throw new HttpError(409, 'CHALLENGE_ENDED', 'Someone has already won this challenge');
    }
    await transaction.insert(challengeParticipants).values({ challengeId: challenge.id, userId });
  });
  return getChallenge(userId, challenge.id);
}

/** Leaves a challenge. One that nobody is left in is deleted. */
export async function leaveChallenge(userId: string, challengeId: string) {
  await db.transaction(async (transaction) => {
    const [left] = await transaction
      .delete(challengeParticipants)
      .where(and(eq(challengeParticipants.challengeId, challengeId), eq(challengeParticipants.userId, userId)))
      .returning({ id: challengeParticipants.id });
    if (!left) throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'Challenge was not found');

    const [{ remaining }] = await transaction
      .select({ remaining: count() })
      .from(challengeParticipants)
      .where(eq(challengeParticipants.challengeId, challengeId));
    if (!remaining) await transaction.delete(challenges).where(eq(challenges.id, challengeId));
  });
}

/** Records who has reached the goal of a challenge that is still running. Called whenever net worth is worked out. */
export async function markReachedChallengeGoals(userId: string, currency: string, netWorth: string) {
  const pending = await db
    .select({ id: challengeParticipants.id, challenge: challenges })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(and(eq(challengeParticipants.userId, userId), isNull(challengeParticipants.reachedAt)));
  const running = pending.filter(({ challenge }) => !isOver(challenge));
  const { convertExact } = await createCurrencyConverter(currency, running.map(({ challenge }) => challenge.currency));
  const reachedIds = running
    .filter(({ challenge }) => convertExact(challenge.targetAmount, challenge.currency).lte(netWorth))
    .map(({ id }) => id);
  if (!reachedIds.length) return;

  await db
    .update(challengeParticipants)
    .set({ reachedAt: new Date() })
    .where(and(inArray(challengeParticipants.id, reachedIds), isNull(challengeParticipants.reachedAt)));
}

async function describeChallenge(challenge: Challenge, viewerId: string) {
  // Working out each person's net worth records anyone who has just reached the goal, even if they have
  // not opened the app since. Only the viewer's own figures are used below.
  const before = await loadParticipants(challenge.id);
  const summaries = await Promise.all(before.map(({ userId }) => getWealthSummary(userId)));
  const summary = summaries[before.findIndex(({ userId }) => userId === viewerId)];
  const rows = await loadParticipants(challenge.id);
  const winner = rows.filter((row) => row.reachedAt).sort((left, right) => left.reachedAt!.getTime() - right.reachedAt!.getTime())[0];

  const participants = await Promise.all(rows.map(async ({ id, userId, displayName, avatar, reachedAt }) => {
    const isMe = userId === viewerId;
    return { id, displayName, avatar, isMe, reachedAt, ...(isMe && summary ? { percentage: await percentageOf(summary, challenge) } : {}) };
  }));

  return {
    id: challenge.id,
    title: challenge.title,
    targetAmount: challenge.targetAmount,
    currency: challenge.currency,
    endsOn: challenge.endsOn,
    inviteCode: challenge.inviteCode,
    status: winner || isOver(challenge) ? 'finished' : rows.length < maxParticipants ? 'waiting' : 'running',
    winnerId: winner?.id ?? null,
    participants,
  };
}

function loadParticipants(challengeId: string) {
  return db
    .select({
      id: challengeParticipants.id,
      userId: challengeParticipants.userId,
      reachedAt: challengeParticipants.reachedAt,
      displayName: users.displayName,
      avatar: users.avatar,
    })
    .from(challengeParticipants)
    .innerJoin(users, eq(users.id, challengeParticipants.userId))
    .where(eq(challengeParticipants.challengeId, challengeId))
    .orderBy(challengeParticipants.joinedAt);
}

/** A whole percentage, rounded down so that nobody reads 100% before they get there. */
async function percentageOf({ netWorth, currency }: { netWorth: string; currency: string }, challenge: Challenge) {
  const { convertExact } = await createCurrencyConverter(currency, [challenge.currency]);
  const { percentage } = calculateGoalProgress(netWorth, convertExact(challenge.targetAmount, challenge.currency).toString());
  return Decimal.max(0, Decimal.min(100, new Decimal(percentage))).floor().toNumber();
}

async function findJoinable(code: string) {
  const [challenge] = await db.select().from(challenges).where(eq(challenges.inviteCode, code)).limit(1);
  if (!challenge) throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'No challenge has this code. Check it and try again.');
  if (isOver(challenge)) throw new HttpError(409, 'CHALLENGE_ENDED', 'This challenge has already ended');
  return challenge;
}

/** The last day counts in full, in UTC. */
function isOver(challenge: Pick<Challenge, 'endsOn'>) {
  return todayUtc() > challenge.endsOn;
}

async function requireRoomForAnotherChallenge(userId: string) {
  const rows = await db
    .select({ endsOn: challenges.endsOn })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(eq(challengeParticipants.userId, userId));
  if (rows.filter((row) => !isOver(row)).length >= maxOpenChallenges) {
    throw new HttpError(409, 'TOO_MANY_CHALLENGES', `You can take part in up to ${maxOpenChallenges} challenges at once`);
  }
}

/** Someone already past the goal would win on the first day. */
async function requireGoalAhead(userId: string, targetAmount: string, targetCurrency: string) {
  const { netWorth, currency } = await getWealthSummary(userId);
  const { convertExact } = await createCurrencyConverter(currency, [targetCurrency]);
  if (convertExact(targetAmount, targetCurrency).lte(netWorth)) {
    throw new HttpError(422, 'GOAL_ALREADY_REACHED', 'Your net worth is already above this goal, so you would win straight away');
  }
}

function createInviteCode() {
  return Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
}
