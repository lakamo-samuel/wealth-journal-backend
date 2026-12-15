import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../src/database/index.js';
import { challenges } from '../src/database/schema/challenges.js';
import { addAsset, addLiability, createAccount, daysFromToday, useApi, type Account } from './helpers.js';

useApi();

let host: Account;
let guest: Account;
beforeEach(async () => {
  [host, guest] = await Promise.all([createAccount(), createAccount()]);
});

const goal = { title: 'Race to a million', targetAmount: '1000000.00', endsOn: daysFromToday(60) };

async function startChallenge() {
  const created = await host.post('/challenges', goal);
  expect(created.status).toBe(201);
  return created.data;
}

async function startAndJoin() {
  const challenge = await startChallenge();
  expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).status).toBe(200);
  return challenge;
}

/** Every number in a response, so that none of them can describe someone else's money. */
function numbersIn(value: unknown): string[] {
  if (typeof value === 'number') return [String(value)];
  if (typeof value === 'string') return /^-?\d+(\.\d+)?$/.test(value) ? [value] : [];
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
}

describe('starting and joining', () => {
  it('shows the agreed goal before joining and then races both people to it', async () => {
    const challenge = await startChallenge();
    expect(challenge).toMatchObject({ status: 'waiting', targetAmount: '1000000.00', currency: 'NGN', winnerId: null });
    expect(challenge.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    const preview = await guest.get(`/challenges/invites/${challenge.inviteCode.toLowerCase()}`);
    expect(preview.data).toEqual({ title: goal.title, targetAmount: '1000000.00', currency: 'NGN', endsOn: goal.endsOn, hostName: 'Test User', alreadyJoined: false });

    const joined = await guest.post('/challenges/join', { code: challenge.inviteCode });
    expect(joined.data).toMatchObject({ id: challenge.id, status: 'running' });
    expect(joined.data.participants).toHaveLength(2);
    expect((await host.get('/challenges')).data.map((item: { id: string }) => item.id)).toEqual([challenge.id]);
  });

  it('turns away a third person, a second join and an unknown code', async () => {
    const challenge = await startAndJoin();
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).error?.code).toBe('ALREADY_JOINED');
    expect((await (await createAccount()).post('/challenges/join', { code: challenge.inviteCode })).error?.code).toBe('CHALLENGE_FULL');
    expect((await guest.post('/challenges/join', { code: 'ZZZZZZZZ' })).status).toBe(404);
  });

  it('refuses a goal that someone has already passed', async () => {
    await addAsset(host, { currentValue: '2000000.00' });
    expect((await host.post('/challenges', goal)).error?.code).toBe('GOAL_ALREADY_REACHED');

    const challenge = await (await createAccount()).post('/challenges', goal);
    expect((await host.post('/challenges/join', { code: challenge.data.inviteCode })).error?.code).toBe('GOAL_ALREADY_REACHED');
  });

  it('needs an end date after today', async () => {
    expect((await host.post('/challenges', { ...goal, endsOn: daysFromToday(0) })).status).toBe(400);
    expect((await host.post('/challenges', { ...goal, endsOn: daysFromToday(6 * 366) })).status).toBe(400);
  });
});

describe('privacy', () => {
  it('shares nothing about the other person’s money', async () => {
    await addAsset(host, { currentValue: '600000.00' });
    await addAsset(guest, { currentValue: '250000.00' });
    await addLiability(guest, '50000.00');
    const challenge = await startAndJoin();

    const seenByHost = (await host.get(`/challenges/${challenge.id}`)).data;
    const me = seenByHost.participants.find((participant: { isMe: boolean }) => participant.isMe);
    const other = seenByHost.participants.find((participant: { isMe: boolean }) => !participant.isMe);
    expect(me.percentage).toBe(60);
    expect(Object.keys(other).sort()).toEqual(['avatar', 'displayName', 'id', 'isMe', 'reachedAt']);
    expect(numbersIn(other)).toEqual([]);
    expect(JSON.stringify(seenByHost)).not.toMatch(/250000|50000|200000|\b20\b/);
  });

  it('hides a challenge from anyone not taking part', async () => {
    const challenge = await startChallenge();
    const stranger = await createAccount();
    expect((await stranger.get(`/challenges/${challenge.id}`)).status).toBe(404);
    expect((await stranger.get('/challenges')).data).toEqual([]);
  });
});

describe('winning', () => {
  it('goes to whoever reaches the goal first, and stays theirs', async () => {
    const challenge = await startAndJoin();
    const guestId = (await guest.get(`/challenges/${challenge.id}`)).data.participants.find((participant: { isMe: boolean }) => participant.isMe).id;

    await addAsset(guest, { currentValue: '1000000.00' });
    const won = (await host.get(`/challenges/${challenge.id}`)).data;
    expect(won).toMatchObject({ status: 'finished', winnerId: guestId });
    expect(won.participants.find((participant: { id: string }) => participant.id === guestId).reachedAt).not.toBeNull();

    await addAsset(host, { currentValue: '5000000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data.winnerId).toBe(guestId);
    expect((await (await createAccount()).post('/challenges/join', { code: challenge.inviteCode })).status).toBe(409);
  });

  it('has no winner when nobody gets there before the end', async () => {
    const challenge = await startAndJoin();
    await db.update(challenges).set({ endsOn: daysFromToday(-1) }).where(eq(challenges.id, challenge.id));
    await addAsset(host, { currentValue: '3000000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data).toMatchObject({ status: 'finished', winnerId: null });
  });
});

it('is deleted once everyone has left', async () => {
  const challenge = await startAndJoin();
  expect((await host.delete(`/challenges/${challenge.id}/participation`)).status).toBe(204);
  expect((await guest.get(`/challenges/${challenge.id}`)).data.status).toBe('waiting');
  expect((await guest.delete(`/challenges/${challenge.id}/participation`)).status).toBe(204);
  expect(await db.select().from(challenges).where(eq(challenges.id, challenge.id))).toEqual([]);
});
