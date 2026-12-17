import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '../src/database/index.js';
import { challenges } from '../src/database/schema/challenges.js';
import { sentPushes } from './network.setup.js';
import { createPublicChallenge } from '../src/modules/challenges/challenges.service.js';
import { addAsset, addLiability, apiOrigin, createAccount, daysFromToday, useApi, type Account } from './helpers.js';

useApi();

let host: Account;
let guest: Account;
beforeEach(async () => {
  [host, guest] = await Promise.all([createAccount(), createAccount()]);
});

// Most tests count the whole net worth, so that a single asset decides who reaches the goal.
const goal = { mode: 'race', measure: 'reach', title: 'Race to a million', targetAmount: '1000000.00', endsOn: daysFromToday(60) };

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
    expect(preview.data).toEqual({ title: goal.title, mode: 'race', measure: 'reach', capacity: 10, teamNames: null, teamSizes: null, targetAmount: '1000000.00', currency: 'NGN', endsOn: goal.endsOn, hostName: 'Test User', alreadyJoined: false });

    const joined = await guest.post('/challenges/join', { code: challenge.inviteCode });
    expect(joined.data).toMatchObject({ id: challenge.id, status: 'running' });
    expect(joined.data.participants).toHaveLength(2);
    expect((await host.get('/challenges')).data.map((item: { id: string }) => item.id)).toEqual([challenge.id]);
  });

  it('takes up to ten racers, and turns away a second join and an unknown code', async () => {
    const challenge = await startAndJoin();
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).error?.code).toBe('ALREADY_JOINED');
    for (let index = 0; index < 8; index += 1) expect((await (await createAccount()).post('/challenges/join', { code: challenge.inviteCode })).status).toBe(200);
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

it('with one friend takes exactly two people', async () => {
  const challenge = (await host.post('/challenges', { ...goal, capacity: 2 })).data;
  expect(challenge.capacity).toBe(2);
  expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).status).toBe(200);
  expect((await (await createAccount()).post('/challenges/join', { code: challenge.inviteCode })).error?.code).toBe('CHALLENGE_FULL');
  expect((await host.post('/challenges', { ...goal, capacity: 5 })).status).toBe(400);
});

describe('counting growth', () => {
  const growthGoal = { mode: 'race', title: 'Grow by half a million', targetAmount: '500000.00', endsOn: daysFromToday(60) };

  it('is the default, and starts everyone at zero whatever they already own', async () => {
    await addAsset(host, { currentValue: '9000000.00' });
    await addAsset(guest, { currentValue: '100000.00' });
    const challenge = (await host.post('/challenges', growthGoal)).data;
    expect(challenge.measure).toBe('growth');
    await guest.post('/challenges/join', { code: challenge.inviteCode });

    const mine = async (account: Account) => (await account.get(`/challenges/${challenge.id}`)).data.participants.find((participant: { isMe: boolean }) => participant.isMe);
    expect((await mine(host)).percentage).toBe(0);
    expect((await mine(guest)).percentage).toBe(0);

    await addAsset(guest, { currentValue: '250000.00' });
    expect((await mine(guest)).percentage).toBe(50);
    await addAsset(guest, { currentValue: '250000.00' });
    const result = (await host.get(`/challenges/${challenge.id}`)).data;
    expect(result.status).toBe('finished');
    expect(result.winnerId).toBe((await mine(guest)).id);
  });

  it('treats a fall below the starting point as no growth', async () => {
    const asset = await addAsset(host, { currentValue: '400000.00' });
    const challenge = (await host.post('/challenges', growthGoal)).data;
    await host.patch(`/assets/${asset.id}`, { currentValue: '100000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data.participants[0].percentage).toBe(0);
  });

  it('gives nobody a head start while waiting for others to join', async () => {
    const challenge = (await host.post('/challenges', growthGoal)).data;
    await addAsset(host, { currentValue: '600000.00' });
    // Alone, the starter cannot win, however much they grow.
    expect((await host.get(`/challenges/${challenge.id}`)).data).toMatchObject({ status: 'waiting', winnerId: null });

    await guest.post('/challenges/join', { code: challenge.inviteCode });
    const started = (await host.get(`/challenges/${challenge.id}`)).data;
    expect(started).toMatchObject({ status: 'running', winnerId: null });
    expect(started.participants.find((participant: { isMe: boolean }) => participant.isMe).percentage).toBe(0);
  });

  it('lets anyone join, however much they already have', async () => {
    await addAsset(guest, { currentValue: '9000000.00' });
    const challenge = (await host.post('/challenges', growthGoal)).data;
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).status).toBe(200);
    expect((await guest.get(`/challenges/${challenge.id}`)).data.status).toBe('running');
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
    expect(Object.keys(other).sort()).toEqual(['avatar', 'displayName', 'id', 'isMe', 'joinedAt', 'reachedAt', 'status', 'team']);
    expect(JSON.stringify(seenByHost)).not.toContain('startNetWorth');
    expect(numbersIn({ ...other, team: undefined })).toEqual([]);
    // Dates and times are removed first: a time such as 10:20 is not a percentage.
    const withoutDates = JSON.stringify(seenByHost).replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?/g, '');
    expect(withoutDates).not.toMatch(/250000|50000|200000|\b20\b/);
  });

  it('hides a challenge from anyone not taking part', async () => {
    const challenge = await startChallenge();
    const stranger = await createAccount();
    expect((await stranger.get(`/challenges/${challenge.id}`)).status).toBe(404);
    expect((await stranger.post(`/challenges/${challenge.id}/accept`)).status).toBe(404);
    expect((await stranger.post(`/challenges/${challenge.id}/rematch`, { title: 'x', targetAmount: '9.00', endsOn: daysFromToday(9) })).status).toBe(404);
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

  it('tells the others, without amounts', async () => {
    const hostDevice = `ExponentPushToken[${crypto.randomUUID()}]`;
    expect((await host.post('/notifications/push-token', { token: hostDevice })).status).toBe(204);
    const challenge = await startAndJoin();
    await addAsset(guest, { currentValue: '1000000.00' });
    await guest.get(`/challenges/${challenge.id}`);

    // Notifications are sent in the background, after the response.
    const toHost = await vi.waitFor(() => {
      const pushes = sentPushes.filter((push) => push.to === hostDevice);
      expect(pushes).toHaveLength(2);
      return pushes;
    });
    expect(toHost.map((push) => push.title)).toEqual(['A new challenger', 'Test won “Race to a million”']);
    expect(toHost.every((push) => push.data.url === `/challenges/${challenge.id}`)).toBe(true);
    expect(toHost.map((push) => push.title + push.body).join(' ')).not.toMatch(/\d/);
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

describe('teams', () => {
  const teamGoal = { ...goal, mode: 'teams' };

  it('are won by the first team whose members have all reached the goal', async () => {
    const challenge = (await host.post('/challenges', teamGoal)).data;
    const [hostPartner, rival] = [await createAccount(), await createAccount()];
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode })).error?.code).toBe('TEAM_REQUIRED');
    await hostPartner.post('/challenges/join', { code: challenge.inviteCode, team: 1 });
    await guest.post('/challenges/join', { code: challenge.inviteCode, team: 2 });
    await rival.post('/challenges/join', { code: challenge.inviteCode, team: 2 });

    await addAsset(host, { currentValue: '1000000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data).toMatchObject({ status: 'running', winningTeam: null, teamNames: ['Team Test', 'Team Test'] });

    await addAsset(guest, { currentValue: '1000000.00' });
    await addAsset(rival, { currentValue: '1000000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data).toMatchObject({ status: 'finished', winningTeam: 2 });

    await addAsset(hostPartner, { currentValue: '1000000.00' });
    expect((await host.get(`/challenges/${challenge.id}`)).data.winningTeam).toBe(2);
  });

  it('are named after their first member, and the second is open until someone joins it', async () => {
    const named = await createAccount('Tobi Bello');
    const challenge = (await host.post('/challenges', teamGoal)).data;
    expect(challenge.teamNames).toEqual(['Team Test', 'Open team']);
    expect((await named.get(`/challenges/invites/${challenge.inviteCode}`)).data).toMatchObject({ teamNames: ['Team Test', 'Open team'], teamSizes: [1, 0] });
    await named.post('/challenges/join', { code: challenge.inviteCode, team: 2 });
    expect((await host.get(`/challenges/${challenge.id}`)).data.teamNames).toEqual(['Team Test', 'Team Tobi']);
  });

  it('hold at most five people each', async () => {
    const challenge = (await host.post('/challenges', teamGoal)).data;
    for (let index = 0; index < 4; index += 1) await (await createAccount()).post('/challenges/join', { code: challenge.inviteCode, team: 1 });
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode, team: 1 })).error?.code).toBe('TEAM_FULL');
    expect((await guest.post('/challenges/join', { code: challenge.inviteCode, team: 2 })).status).toBe(200);
  });
});

describe('rematches', () => {
  it('invite the same people, who can accept or decline', async () => {
    const challenge = await startAndJoin();
    await addAsset(guest, { currentValue: '1000000.00' });
    const rematchGoal = { measure: 'reach', title: 'Round two', targetAmount: '3000000.00', endsOn: daysFromToday(90) };
    const rematch = await host.post(`/challenges/${challenge.id}/rematch`, rematchGoal);
    expect(rematch.status).toBe(201);

    const invited = (await guest.get(`/challenges/${rematch.data.id}`)).data;
    expect(invited.status).toBe('invited');
    expect((await guest.post(`/challenges/${rematch.data.id}/accept`)).data.status).toBe('running');

    // A challenge that ran out of time, between two people who never reached the goal.
    [host, guest] = await Promise.all([createAccount(), createAccount()]);
    const expired = await startAndJoin();
    await db.update(challenges).set({ endsOn: daysFromToday(-1) }).where(eq(challenges.id, expired.id));
    const declined = (await host.post(`/challenges/${expired.id}/rematch`, rematchGoal)).data;
    expect((await guest.delete(`/challenges/${declined.id}/participation`)).status).toBe(204);
    expect((await host.get(`/challenges/${declined.id}`)).data.participants).toHaveLength(1);
  });

  it('wait until the challenge is over', async () => {
    const challenge = await startAndJoin();
    expect((await host.post(`/challenges/${challenge.id}/rematch`, { title: 'Again', targetAmount: '2000000.00', endsOn: daysFromToday(30) })).error?.code).toBe('CHALLENGE_NOT_FINISHED');
  });
});

describe('featured challenges', () => {
  it('can be joined by anyone and name nobody but yourself', async () => {
    const featured = await createPublicChallenge({ title: 'January Sprint', measure: 'reach', targetAmount: '1000000.00', endsOn: daysFromToday(30), currency: 'NGN' });
    expect((await host.get('/challenges/featured')).data.find((item: { id: string }) => item.id === featured.id)).toMatchObject({ measure: 'reach', isMember: false, counts: { joined: 0, reached: 0 } });

    await host.post(`/challenges/${featured.id}/join`);
    await guest.post(`/challenges/${featured.id}/join`);
    await addAsset(guest, { currentValue: '1000000.00' });
    await guest.get(`/challenges/${featured.id}`);

    const seenByHost = (await host.get(`/challenges/${featured.id}`)).data;
    expect(seenByHost).toMatchObject({ isPublic: true, inviteCode: null, winnerId: null, counts: { joined: 2, reached: 1 } });
    expect(seenByHost.participants).toHaveLength(1);
    expect(JSON.stringify(seenByHost)).not.toContain(guest.user.id);
    expect((await host.post(`/challenges/${featured.id}/rematch`, { title: 'x', targetAmount: '2000000.00', endsOn: daysFromToday(9) })).status).toBe(409);
  });
});

it('counts your wins', async () => {
  const challenge = await startAndJoin();
  await addAsset(host, { currentValue: '1000000.00' });
  await host.get(`/challenges/${challenge.id}`);
  expect((await host.get('/challenges/achievements')).data).toEqual({ challengesPlayed: 1, challengesWon: 1, publicGoalsReached: 0, goalsReached: 0, weeklyStreak: 1 });
  expect((await guest.get('/challenges/achievements')).data).toMatchObject({ challengesPlayed: 1, challengesWon: 0 });
});

describe('the invite page', () => {
  it('shows the goal to anyone with the link, safely', async () => {
    const challenge = (await host.post('/challenges', { ...goal, title: '<script>alert(1)</script> race' })).data;
    const page = await fetch(`${apiOrigin()}/join/${challenge.inviteCode}`);
    const html = await page.text();
    expect(page.status).toBe(200);
    expect(html).toContain('&#60;script&#62;');
    expect(html).not.toContain('<script>');
    expect(html).toContain(`wealthjournal://challenges/join?code=${challenge.inviteCode}`);
    expect((await fetch(`${apiOrigin()}/join/NOTACODE`)).status).toBe(404);
  });
});
