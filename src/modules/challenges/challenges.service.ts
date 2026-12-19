import { randomInt } from 'node:crypto';

import { Decimal } from 'decimal.js';
import { and, count, eq, isNotNull, isNull } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { challengeParticipants, challenges } from '../../database/schema/challenges.js';
import { financialActivities, wealthMilestones } from '../../database/schema/financial.js';
import { users } from '../../database/schema/users.js';
import { createCurrencyConverter } from '../../domain/financial/exchange-rates.js';
import { asMoney, calculateGoalProgress } from '../../domain/financial/money.js';
import { getAccountCurrency } from '../../utils/account.js';
import { todayUtc } from '../../utils/date.js';
import { avatarOf } from '../../utils/avatar.js';
import { HttpError } from '../../utils/http-error.js';
import { notify } from '../notifications/push.js';
import { calculateWealthSummary, getWealthSummary } from '../wealth/wealth.service.js';
import type { ChallengeGoalInput, CreateChallengeInput } from './challenges.schemas.js';

/*
 * Everyone races to the same goal. It counts either what their net worth grows by once the race starts
 * ('growth', so everyone starts at zero whatever they already own) or their whole net worth ('reach').
 * In a race the first to reach it wins; in teams, the first team whose members have all reached it wins. Public challenges have no winner: they count how many get there.
 *
 * Nothing about anyone's money is shared. Others only learn whether, and when, someone reached the goal.
 * With a shared target even a percentage would give a net worth away, so only your own is returned,
 * and in public challenges strangers are not named at all.
 */

const maxTeamSize = 5;
const maxOpenChallenges = 10;
// No 0/O or 1/I/L, so that a code read aloud or typed from a screenshot is not mistaken.
const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

type Challenge = typeof challenges.$inferSelect;
type Member = Awaited<ReturnType<typeof loadMembers>>[number];
type Summary = Awaited<ReturnType<typeof getWealthSummary>>;
/** Net worth is worked out once per person per request, however many challenges they share. */
type SummaryCache = Map<string, Promise<Summary>>;

export async function listChallenges(userId: string) {
  const rows = await db
    .select({ challenge: challenges })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(eq(challengeParticipants.userId, userId))
    .orderBy(challenges.endsOn);
  const cache: SummaryCache = new Map();
  return Promise.all(rows.map(({ challenge }) => describeChallenge(challenge, userId, cache)));
}

export async function getChallenge(userId: string, challengeId: string) {
  // Membership is checked first: someone not taking part learns nothing, not even that the challenge exists,
  // and does not get to set off the work of describing it.
  const [row] = await db
    .select({ challenge: challenges })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(and(eq(challengeParticipants.challengeId, challengeId), eq(challengeParticipants.userId, userId)))
    .limit(1);
  if (!row) throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'Challenge was not found');
  return describeChallenge(row.challenge, userId, new Map());
}

export async function createChallenge(userId: string, input: CreateChallengeInput) {
  await requireRoomForAnotherChallenge(userId);
  const currency = await getAccountCurrency(userId);
  await requireGoalAhead(userId, input, currency);
  const startNetWorth = await startingPointFor(userId, input, currency);

  const id = await db.transaction(async (transaction) => {
    const [challenge] = await transaction
      .insert(challenges)
      .values({ title: input.title, measure: input.measure, targetAmount: input.targetAmount, endsOn: input.endsOn, mode: input.mode, capacity: input.mode === 'race' ? input.capacity : 10, currency, inviteCode: createInviteCode() })
      .returning({ id: challenges.id });
    // The starter of a team challenge is the first member of the first team.
    await transaction.insert(challengeParticipants).values({ challengeId: challenge.id, userId, team: input.mode === 'teams' ? 1 : null, startNetWorth });
    return challenge.id;
  });
  return getChallenge(userId, id);
}

/** A featured challenge anyone can join. Only the app's owner creates these, with `pnpm challenges:public`. */
export async function createPublicChallenge(input: ChallengeGoalInput & { currency: string }) {
  const [challenge] = await db
    .insert(challenges)
    .values({ ...input, isPublic: true, inviteCode: createInviteCode() })
    .returning();
  return challenge;
}

/** What anyone with the link may see before signing in: the goal, never the people. */
export async function publicInvite(code: string) {
  const { title, mode, measure, targetAmount, currency, endsOn } = await findJoinable(code);
  return { title, mode, measure, targetAmount, currency, endsOn };
}

/** What someone with the code agrees to by joining. */
export async function previewChallenge(userId: string, code: string) {
  const challenge = await findJoinable(code);
  const members = (await loadMembers(challenge.id)).filter((member) => member.status === 'joined');
  return {
    title: challenge.title,
    mode: challenge.mode,
    measure: challenge.measure,
    capacity: challenge.capacity,
    teamNames: teamNamesOf(challenge, members),
    teamSizes: challenge.mode === 'teams' ? [1, 2].map((team) => members.filter((member) => member.team === team).length) : null,
    targetAmount: challenge.targetAmount,
    currency: challenge.currency,
    endsOn: challenge.endsOn,
    hostName: members[0]?.displayName ?? null,
    alreadyJoined: members.some((member) => member.userId === userId),
  };
}

export async function joinChallenge(userId: string, code: string, team?: 1 | 2) {
  const challenge = await findJoinable(code);
  if (challenge.mode === 'teams' && !team) throw new HttpError(400, 'TEAM_REQUIRED', 'Choose a team to join');
  await addParticipant(userId, challenge, challenge.mode === 'teams' ? team! : null);
  return getChallenge(userId, challenge.id);
}

export async function listFeaturedChallenges(userId: string) {
  const open = await db.select().from(challenges).where(eq(challenges.isPublic, true)).orderBy(challenges.endsOn);
  const running = open.filter((challenge) => !isOver(challenge));
  return Promise.all(running.map(async (challenge) => ({
    id: challenge.id,
    title: challenge.title,
    measure: challenge.measure,
    targetAmount: challenge.targetAmount,
    currency: challenge.currency,
    endsOn: challenge.endsOn,
    counts: await countPublic(challenge.id),
    isMember: (await loadMembers(challenge.id)).some((member) => member.userId === userId),
  })));
}

export async function joinPublicChallenge(userId: string, challengeId: string) {
  const [challenge] = await db.select().from(challenges).where(and(eq(challenges.id, challengeId), eq(challenges.isPublic, true))).limit(1);
  if (!challenge) throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'Challenge was not found');
  if (isOver(challenge)) throw new HttpError(409, 'CHALLENGE_ENDED', 'This challenge has already ended');
  await addParticipant(userId, challenge, null);
  return getChallenge(userId, challenge.id);
}

/** Starts a new challenge with the same people and teams. The others are invited rather than signed up. */
export async function startRematch(userId: string, challengeId: string, input: ChallengeGoalInput) {
  const previous = await getChallenge(userId, challengeId);
  if (previous.isPublic) throw new HttpError(409, 'REMATCH_NOT_AVAILABLE', 'Featured challenges cannot be rematched');
  if (previous.status !== 'finished') throw new HttpError(409, 'CHALLENGE_NOT_FINISHED', 'A rematch can start once this challenge is over');

  await requireRoomForAnotherChallenge(userId);
  const currency = await getAccountCurrency(userId);
  await requireGoalAhead(userId, input, currency);
  const startNetWorth = await startingPointFor(userId, input, currency);

  const [source] = await db.select().from(challenges).where(eq(challenges.id, challengeId));
  const people = (await loadMembers(challengeId)).filter((member) => member.status === 'joined');
  const me = people.find((member) => member.userId === userId)!;

  const id = await db.transaction(async (transaction) => {
    const [challenge] = await transaction
      .insert(challenges)
      .values({ ...input, mode: source.mode, capacity: source.capacity, currency, inviteCode: createInviteCode() })
      .returning({ id: challenges.id });
    await transaction.insert(challengeParticipants).values(people.map((member) => ({
      challengeId: challenge.id,
      userId: member.userId,
      team: member.team,
      status: member.userId === userId ? 'joined' as const : 'invited' as const,
      // Invited people's starting point is taken when they accept.
      startNetWorth: member.userId === userId ? startNetWorth : null,
    })));
    return challenge.id;
  });

  void notify(people.filter((member) => member.userId !== userId).map((member) => member.userId), {
    title: 'Rematch?',
    body: `${firstName(me.displayName)} invited you to “${input.title}”.`,
    url: `/challenges/${id}`,
  });
  return getChallenge(userId, id);
}

export async function acceptInvitation(userId: string, challengeId: string) {
  const [invitation] = await db
    .select({ challenge: challenges, id: challengeParticipants.id })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(and(eq(challengeParticipants.challengeId, challengeId), eq(challengeParticipants.userId, userId), eq(challengeParticipants.status, 'invited')))
    .limit(1);
  if (!invitation) throw new HttpError(404, 'INVITATION_NOT_FOUND', 'There is no invitation to accept');
  if (isOver(invitation.challenge)) throw new HttpError(409, 'CHALLENGE_ENDED', 'This challenge has already ended');
  await requireRoomForAnotherChallenge(userId);
  await requireGoalAhead(userId, invitation.challenge, invitation.challenge.currency);
  const startNetWorth = await startingPointFor(userId, invitation.challenge, invitation.challenge.currency);

  const wasStarted = hasStarted(invitation.challenge, await loadMembers(challengeId));
  await db.update(challengeParticipants).set({ status: 'joined', joinedAt: new Date(), startNetWorth }).where(eq(challengeParticipants.id, invitation.id));
  await startRaceIfJustStarted(invitation.challenge, wasStarted);
  await announceJoin(userId, invitation.challenge);
  return getChallenge(userId, challengeId);
}

/** Leaves a challenge, or declines an invitation. One that nobody is left in is deleted. */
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
      .where(and(eq(challengeParticipants.challengeId, challengeId), eq(challengeParticipants.status, 'joined')));
    const [challenge] = await transaction.select({ isPublic: challenges.isPublic }).from(challenges).where(eq(challenges.id, challengeId));
    // Featured challenges stay up for others to join.
    if (!remaining && !challenge?.isPublic) await transaction.delete(challenges).where(eq(challenges.id, challengeId));
  });
}

/** Records who has reached the goal of a challenge that is still running. Called whenever net worth is worked out. */
export async function markReachedChallengeGoals(userId: string, currency: string, netWorth: string) {
  const pending = await db
    .select({ id: challengeParticipants.id, startNetWorth: challengeParticipants.startNetWorth, challenge: challenges })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challenges.id, challengeParticipants.challengeId))
    .where(and(eq(challengeParticipants.userId, userId), eq(challengeParticipants.status, 'joined'), isNull(challengeParticipants.reachedAt)));
  const open = pending.filter(({ challenge }) => !isOver(challenge));
  // A race only counts once it has started, so nobody wins while waiting for others to join.
  const started = await Promise.all(open.map(async ({ challenge }) => challenge.isPublic || hasStarted(challenge, await loadMembers(challenge.id))));
  const running = open.filter((_, index) => started[index]);
  const { convertExact } = await createCurrencyConverter(currency, running.map(({ challenge }) => challenge.currency));
  const reached = running.filter(({ challenge, startNetWorth }) => convertExact(challenge.targetAmount, challenge.currency).lte(countedAmount(netWorth, startNetWorth, challenge.currency, convertExact)));
  if (!reached.length) return;

  for (const { id, challenge } of reached) {
    const before = await loadMembers(challenge.id);
    const [updated] = await db
      .update(challengeParticipants)
      .set({ reachedAt: new Date() })
      .where(and(eq(challengeParticipants.id, id), isNull(challengeParticipants.reachedAt)))
      .returning({ id: challengeParticipants.id });
    // Another request got there first and has already told everyone.
    if (!updated || challenge.isPublic) continue;
    await announceReached(userId, challenge, before);
  }
}

/** Your own wins, goals and record-keeping habit. Never shown to anyone else. */
export async function getAchievements(userId: string) {
  const mine = await listChallenges(userId);
  const finished = mine.filter((challenge) => challenge.status === 'finished' && !challenge.isPublic);
  const won = finished.filter((challenge) => {
    const me = challenge.participants.find((participant) => participant.isMe);
    return challenge.mode === 'teams' ? challenge.winningTeam !== null && me?.team === challenge.winningTeam : challenge.winnerId === me?.id;
  });
  const [{ goalsReached }] = await db
    .select({ goalsReached: count() })
    .from(wealthMilestones)
    .where(and(eq(wealthMilestones.userId, userId), isNotNull(wealthMilestones.rewardGrantedAt)));
  const activity = await db.select({ createdAt: financialActivities.createdAt }).from(financialActivities).where(eq(financialActivities.userId, userId));

  return {
    challengesPlayed: finished.length,
    challengesWon: won.length,
    publicGoalsReached: mine.filter((challenge) => challenge.isPublic && challenge.participants.some((participant) => participant.isMe && participant.reachedAt)).length,
    goalsReached,
    weeklyStreak: countWeeklyStreak(activity.map(({ createdAt }) => createdAt)),
  };
}

/**
 * Weeks in a row, up to this one, in which something was recorded. A streak survives until a whole week passes
 * without an update, so the current week only adds to it once something is recorded.
 */
export function countWeeklyStreak(dates: Date[], now = new Date()) {
  const weeks = new Set(dates.map(weekNumber));
  let week = weekNumber(now);
  if (!weeks.has(week)) week -= 1;
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week -= 1;
  }
  return streak;
}

/** Weeks since 5 January 1970, a Monday, so that each week runs Monday to Sunday in UTC. */
function weekNumber(date: Date) {
  return Math.floor((date.getTime() - Date.UTC(1970, 0, 5)) / (7 * 86_400_000));
}

async function describeChallenge(challenge: Challenge, viewerId: string, cache: SummaryCache) {
  const summaryOf = (userId: string) => {
    if (!cache.has(userId)) cache.set(userId, getWealthSummary(userId));
    return cache.get(userId)!;
  };
  const before = await loadMembers(challenge.id);
  // Working out everyone's net worth records anyone who has just reached the goal, even if they have not
  // opened the app since. In a public challenge only the viewer's is worked out: the rest catch up as they use the app.
  const joinedBefore = before.filter((member) => member.status === 'joined' && (!challenge.isPublic || member.userId === viewerId));
  await Promise.all(joinedBefore.map((member) => summaryOf(member.userId)));
  const members = await loadMembers(challenge.id);
  const me = members.find((member) => member.userId === viewerId);
  const myPercentage = me?.status === 'joined' ? await percentageOf(await summaryOf(viewerId), challenge, me.startNetWorth) : undefined;
  const result = findResult(challenge, members);

  const visible = challenge.isPublic ? members.filter((member) => member.userId === viewerId) : members;
  return {
    id: challenge.id,
    title: challenge.title,
    mode: challenge.mode,
    measure: challenge.measure,
    capacity: challenge.capacity,
    teamNames: teamNamesOf(challenge, members),
    isPublic: challenge.isPublic,
    targetAmount: challenge.targetAmount,
    currency: challenge.currency,
    endsOn: challenge.endsOn,
    inviteCode: challenge.isPublic ? null : challenge.inviteCode,
    status: statusOf(challenge, members, result, me),
    winnerId: result.winner?.id ?? null,
    winningTeam: result.winningTeam,
    counts: challenge.isPublic ? await countPublic(challenge.id) : null,
    participants: visible.map((member) => ({
      id: member.id,
      displayName: member.displayName,
      avatar: avatarOf(member.userId, member.avatar),
      isMe: member.userId === viewerId,
      status: member.status,
      team: member.team,
      reachedAt: member.reachedAt,
      joinedAt: member.joinedAt,
      ...(member.userId === viewerId && myPercentage !== undefined ? { percentage: myPercentage } : {}),
    })),
  };
}

type Standing = Pick<Member, 'id' | 'status' | 'team' | 'reachedAt'>;
type Result = { winner: Standing | null; winningTeam: 1 | 2 | null };

function findResult(challenge: Challenge, members: Standing[]): Result {
  const joined = members.filter((member) => member.status === 'joined');
  if (challenge.isPublic) return { winner: null, winningTeam: null };
  if (challenge.mode === 'race') {
    const winner = joined.filter((member) => member.reachedAt).sort((left, right) => left.reachedAt!.getTime() - right.reachedAt!.getTime())[0] ?? null;
    return { winner, winningTeam: null };
  }
  // A team finishes when its last member reaches the goal; the earliest finish wins.
  const finishes = ([1, 2] as const).map((team) => {
    const teamMembers = joined.filter((member) => member.team === team);
    const done = teamMembers.length > 0 && teamMembers.every((member) => member.reachedAt);
    return { team, at: done ? Math.max(...teamMembers.map((member) => member.reachedAt!.getTime())) : Infinity };
  }).sort((left, right) => left.at - right.at);
  return { winner: null, winningTeam: Number.isFinite(finishes[0].at) ? finishes[0].team : null };
}

function statusOf(challenge: Challenge, members: Member[], result: Result, me: Member | undefined) {
  if (me?.status === 'invited') return isOver(challenge) ? 'finished' : 'invited';
  if (result.winner || result.winningTeam || isOver(challenge)) return 'finished';
  if (challenge.isPublic) return 'running';
  const joined = members.filter((member) => member.status === 'joined');
  return hasStarted(challenge, members) ? 'running' : 'waiting';
}

/** A race needs two people, and a team challenge someone on each team. */
function hasStarted(challenge: Pick<Challenge, 'mode'>, members: Pick<Member, 'status' | 'team'>[]) {
  const joined = members.filter((member) => member.status === 'joined');
  if (challenge.mode === 'teams') return [1, 2].every((team) => joined.some((member) => member.team === team));
  return joined.length >= 2;
}

/**
 * When a race starts, growth is measured from that moment for everyone, so whoever waited longest for the
 * others to join gets no head start. Joining a race that has already started keeps the joiner's own start.
 */
async function startRaceIfJustStarted(challenge: Challenge, wasStarted: boolean) {
  if (challenge.isPublic || challenge.measure !== 'growth' || wasStarted) return;
  const members = await loadMembers(challenge.id);
  if (!hasStarted(challenge, members)) return;
  const joined = members.filter((member) => member.status === 'joined');
  await Promise.all(joined.map(async (member) => {
    const startNetWorth = await startingPointFor(member.userId, challenge, challenge.currency);
    await db.update(challengeParticipants).set({ startNetWorth }).where(eq(challengeParticipants.id, member.id));
  }));
}

async function addParticipant(userId: string, challenge: Challenge, team: 1 | 2 | null) {
  await requireRoomForAnotherChallenge(userId);
  await requireGoalAhead(userId, challenge, challenge.currency);
  const startNetWorth = await startingPointFor(userId, challenge, challenge.currency);

  const wasStarted = hasStarted(challenge, await loadMembers(challenge.id));
  await db.transaction(async (transaction) => {
    // Locks the challenge so that people joining at once cannot overfill it.
    await transaction.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, challenge.id)).for('update');
    const members = await transaction.select().from(challengeParticipants).where(eq(challengeParticipants.challengeId, challenge.id));
    const joined = members.filter((member) => member.status === 'joined');
    if (members.some((member) => member.userId === userId)) throw new HttpError(409, 'ALREADY_JOINED', 'You are already in this challenge');
    if (!challenge.isPublic) {
      if (challenge.mode === 'race' && joined.length >= challenge.capacity) {
        throw new HttpError(409, 'CHALLENGE_FULL', challenge.capacity === 2 ? 'This challenge is between two people, and both have joined' : `This challenge already has ${challenge.capacity} people`);
      }
      if (challenge.mode === 'teams' && joined.filter((member) => member.team === team).length >= maxTeamSize) {
        throw new HttpError(409, 'TEAM_FULL', `That team already has ${maxTeamSize} people`);
      }
      const result = findResult(challenge, joined);
      if (result.winner || result.winningTeam) {
        throw new HttpError(409, 'CHALLENGE_ENDED', 'Someone has already won this challenge');
      }
    }
    await transaction.insert(challengeParticipants).values({ challengeId: challenge.id, userId, team, startNetWorth });
  });
  await startRaceIfJustStarted(challenge, wasStarted);
  if (!challenge.isPublic) await announceJoin(userId, challenge);
}

async function announceJoin(userId: string, challenge: Challenge) {
  const members = await loadMembers(challenge.id);
  const newcomer = members.find((member) => member.userId === userId);
  void notify(others(members, userId), {
    title: 'A new challenger',
    body: `${firstName(newcomer?.displayName ?? 'Someone')} joined “${challenge.title}”.`,
    url: `/challenges/${challenge.id}`,
  });
}

async function announceReached(userId: string, challenge: Challenge, before: Member[]) {
  const members = await loadMembers(challenge.id);
  const reacher = members.find((member) => member.userId === userId);
  const name = firstName(reacher?.displayName ?? 'Someone');
  const previous = findResult(challenge, before);
  const wasDecided = Boolean(previous.winner || previous.winningTeam);
  const result = findResult(challenge, members);
  const url = `/challenges/${challenge.id}`;

  if (!wasDecided && result.winner) {
    void notify(others(members, userId), { title: `${name} won “${challenge.title}”`, body: 'They reached the goal first. Fancy a rematch?', url });
  } else if (!wasDecided && result.winningTeam) {
    const team = teamNamesOf(challenge, members)![result.winningTeam - 1];
    void notify(members.filter((member) => member.status === 'joined').map((member) => member.userId), { title: `${team} won “${challenge.title}”`, body: 'Every member reached the goal.', url });
  } else if (!wasDecided) {
    void notify(others(members, userId), { title: `${name} reached the goal`, body: `In “${challenge.title}”. Keep going!`, url });
  }
}

const others = (members: Member[], userId: string) => members.filter((member) => member.status === 'joined' && member.userId !== userId).map((member) => member.userId);

function loadMembers(challengeId: string) {
  return db
    .select({
      id: challengeParticipants.id,
      userId: challengeParticipants.userId,
      status: challengeParticipants.status,
      team: challengeParticipants.team,
      reachedAt: challengeParticipants.reachedAt,
      joinedAt: challengeParticipants.joinedAt,
      startNetWorth: challengeParticipants.startNetWorth,
      displayName: users.displayName,
      avatar: users.avatar,
    })
    .from(challengeParticipants)
    .innerJoin(users, eq(users.id, challengeParticipants.userId))
    .where(eq(challengeParticipants.challengeId, challengeId))
    .orderBy(challengeParticipants.joinedAt);
}

async function countPublic(challengeId: string) {
  const joinedRows = and(eq(challengeParticipants.challengeId, challengeId), eq(challengeParticipants.status, 'joined'));
  const [[{ joined }], [{ reached }]] = await Promise.all([
    db.select({ joined: count() }).from(challengeParticipants).where(joinedRows),
    db.select({ reached: count() }).from(challengeParticipants).where(and(joinedRows, isNotNull(challengeParticipants.reachedAt))),
  ]);
  return { joined, reached };
}

/** A whole percentage, rounded down so that nobody reads 100% before they get there. */
async function percentageOf({ netWorth, currency }: Summary, challenge: Challenge, startNetWorth: string | null) {
  const { convertExact } = await createCurrencyConverter(currency, [challenge.currency]);
  const counted = countedAmount(netWorth, startNetWorth, challenge.currency, convertExact);
  const { percentage } = calculateGoalProgress(counted.toString(), convertExact(challenge.targetAmount, challenge.currency).toString());
  return Decimal.max(0, Decimal.min(100, new Decimal(percentage))).floor().toNumber();
}

async function findJoinable(code: string) {
  const [challenge] = await db.select().from(challenges).where(and(eq(challenges.inviteCode, code), eq(challenges.isPublic, false))).limit(1);
  if (!challenge) throw new HttpError(404, 'CHALLENGE_NOT_FOUND', 'No challenge has this code. Check it and try again.');
  if (isOver(challenge)) throw new HttpError(409, 'CHALLENGE_ENDED', 'This challenge has already ended');
  return challenge;
}

/** Each team is named after its first member; a team nobody has joined yet is open. */
function teamNamesOf(challenge: Challenge, members: Pick<Member, 'team' | 'status' | 'displayName'>[]) {
  if (challenge.mode !== 'teams') return null;
  const nameOf = (team: 1 | 2) => {
    const first = members.find((member) => member.team === team && member.status === 'joined');
    return first ? `Team ${firstName(first.displayName)}` : 'Open team';
  };
  return [nameOf(1), nameOf(2)] as const;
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
    .where(and(eq(challengeParticipants.userId, userId), eq(challengeParticipants.status, 'joined')));
  if (rows.filter((row) => !isOver(row)).length >= maxOpenChallenges) {
    throw new HttpError(409, 'TOO_MANY_CHALLENGES', `You can take part in up to ${maxOpenChallenges} challenges at once`);
  }
}

/**
 * What counts toward the goal, in the person's own currency: all of their net worth, or only what it has grown
 * by since they joined. A fall below the starting point counts as no growth rather than going below zero.
 */
function countedAmount(netWorth: string, startNetWorth: string | null, challengeCurrency: string, convertExact: (amount: string, source: string | null) => Decimal) {
  if (startNetWorth === null) return new Decimal(netWorth);
  return Decimal.max(0, new Decimal(netWorth).minus(convertExact(startNetWorth, challengeCurrency)));
}

/** Net worth today in the challenge's currency, as the starting point for growth; nothing for challenges that count the total. */
async function startingPointFor(userId: string, challenge: Pick<Challenge, 'measure'>, challengeCurrency: string) {
  if (challenge.measure !== 'growth') return null;
  // Taking a starting point must not count as reaching anything, which an earlier one might suggest.
  const { netWorth, currency } = await calculateWealthSummary(userId);
  const { convertExact } = await createCurrencyConverter(challengeCurrency, [currency]);
  return asMoney(convertExact(netWorth, currency));
}

/** In a challenge that counts the total, someone already past the goal would win on the first day. */
async function requireGoalAhead(userId: string, { measure, targetAmount }: Pick<Challenge, 'measure' | 'targetAmount'>, targetCurrency: string) {
  if (measure !== 'reach') return;
  const { netWorth, currency } = await getWealthSummary(userId);
  const { convertExact } = await createCurrencyConverter(currency, [targetCurrency]);
  if (convertExact(targetAmount, targetCurrency).lte(netWorth)) {
    throw new HttpError(422, 'GOAL_ALREADY_REACHED', 'Your net worth is already above this goal, so you would win straight away');
  }
}

function firstName(displayName: string) {
  return displayName.split(' ')[0] || displayName;
}

function createInviteCode() {
  return Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
}

