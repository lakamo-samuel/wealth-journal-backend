import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../src/database/index.js';
import { pushTokens } from '../src/database/schema/challenges.js';
import { assets, assetValuations, financialActivities, liabilities, liabilityPayments, wealthMilestones } from '../src/database/schema/financial.js';
import { latestCalendarDate } from '../src/utils/date.js';
import { addAsset, addLiability, createAccount, daysFromToday, login, password, refresh, useApi, type Account } from './helpers.js';

useApi();

let account: Account;
beforeEach(async () => {
  account = await createAccount();
});

/** Creates at least one row in every table that holds financial records. */
async function fillAccount(owner: Account) {
  await addAsset(owner);
  const liability = await addLiability(owner);
  await owner.post(`/liabilities/${liability.id}/payments`, { amount: '10.00', paidAt: daysFromToday(0) });
  await owner.post('/milestones', { title: 'Goal', targetAmount: '9000.00' });
  await owner.post('/challenges', { mode: 'race', title: 'Race', targetAmount: '9000.00', endsOn: daysFromToday(30) });
}

it('changes the display name everywhere it is returned', async () => {
  expect(await account.patch('/account', { displayName: '  Ada Obi ' })).toMatchObject({ status: 200, data: { displayName: 'Ada Obi' } });
  expect((await login(account.user.email)).data.user.displayName).toBe('Ada Obi');
  expect((await account.patch('/account', { displayName: ' ' })).status).toBe(400);
});

describe('the profile photo', () => {
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

  it('is returned with the user until it is removed', async () => {
    const defaultAvatar = account.user.avatar;
    expect(defaultAvatar).toMatch(/^avatar-[1-8]$/);
    expect(await account.patch('/account', { avatar: photo })).toMatchObject({ status: 200, data: { avatar: photo, displayName: account.user.displayName } });
    expect((await login(account.user.email)).data.user.avatar).toBe(photo);
    expect((await account.get('/account/export')).data.account.avatar).toBe(photo);

    expect((await account.patch('/account', { avatar: null })).data.avatar).toBe(defaultAvatar);
  });

  it('can be one of the app’s avatars instead', async () => {
    expect(await account.patch('/account', { avatar: 'avatar-3' })).toMatchObject({ status: 200, data: { avatar: 'avatar-3' } });
  });

  it('must be a small JPEG or an avatar name', async () => {
    const invalid = ['avatar-', 'avatar-3.png', 'https://example.com/me.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,PHN2Zz4=', photo.replace('==', 'A'.repeat(150_000))];
    for (const avatar of invalid) expect((await account.patch('/account', { avatar })).status).toBe(400);
    expect((await account.patch('/account', {})).status).toBe(400);
  });
});

describe('changing the password', () => {
  const newPassword = 'a brand new password';

  it('keeps this device signed in and signs out the others', async () => {
    const otherDevice = (await login(account.user.email)).data.tokens;
    const changed = await account.post('/account/password', { currentPassword: password, newPassword });

    expect(changed.status).toBe(200);
    expect((await refresh(changed.data.tokens.refreshToken)).status).toBe(200);
    expect((await refresh(otherDevice.refreshToken)).status).toBe(401);
    expect((await login(account.user.email)).status).toBe(401);
    expect((await login(account.user.email, newPassword)).status).toBe(200);
  });

  it('needs the current password', async () => {
    const response = await account.post('/account/password', { currentPassword: 'not the password', newPassword });
    expect(response).toMatchObject({ status: 403, error: { code: 'INCORRECT_PASSWORD' } });
    expect((await refresh(account.tokens.refreshToken)).status).toBe(200);
  });
});

it('signs out every device of this account only, and stops their notifications', async () => {
  const otherDevice = (await login(account.user.email)).data.tokens;
  await account.post('/notifications/push-token', { token: 'ExponentPushToken[device-of-this-account]' });
  const stranger = await createAccount();
  expect((await account.post('/account/logout-everywhere')).status).toBe(204);

  expect((await refresh(account.tokens.refreshToken)).status).toBe(401);
  expect((await refresh(otherDevice.refreshToken)).status).toBe(401);
  expect((await refresh(stranger.tokens.refreshToken)).status).toBe(200);
  expect(await db.select().from(pushTokens).where(eq(pushTokens.userId, account.user.id))).toEqual([]);
});

it('exports only this account, with archived records and without credentials', async () => {
  await fillAccount(account);
  await fillAccount(await createAccount());
  const [asset] = (await account.get('/assets')).data;
  await account.delete(`/assets/${asset.id}`);

  const { status, data } = await account.get('/account/export');
  expect(status).toBe(200);
  expect(data.account).toMatchObject({ email: account.user.email, currency: 'NGN' });
  expect(data.assets).toMatchObject([{ id: asset.id, archivedAt: expect.any(String) }]);
  for (const key of ['assetValuations', 'liabilities', 'liabilityPayments', 'milestones', 'challenges']) expect(data[key]).toHaveLength(1);
  expect(data.challenges[0]).toMatchObject({ title: 'Race', measure: 'growth', status: 'joined' });
  expect(JSON.stringify(data)).not.toMatch(/password|token/i);
});

describe('deleting the account', () => {
  const ownedTables = [assets, assetValuations, liabilities, liabilityPayments, wealthMilestones, financialActivities];
  const countRows = (userId: string) => Promise.all(ownedTables.map((table) => db.$count(table, eq(table.userId, userId))));

  it('removes every record of this account only', async () => {
    const stranger = await createAccount();
    await Promise.all([fillAccount(account), fillAccount(stranger)]);
    const strangerRows = await countRows(stranger.user.id);

    expect((await account.post('/account/delete', { password })).status).toBe(204);

    expect(await countRows(account.user.id)).toEqual(ownedTables.map(() => 0));
    expect(await countRows(stranger.user.id)).toEqual(strangerRows);
    expect((await login(account.user.email)).status).toBe(401);
    expect((await refresh(account.tokens.refreshToken)).status).toBe(401);
    expect((await account.get('/wealth/summary')).status).toBe(401);
  });

  it('needs the password', async () => {
    expect((await account.post('/account/delete', { password: 'not the password' })).status).toBe(403);
    expect((await login(account.user.email)).status).toBe(200);
  });
});

it("accepts today's date from the time zone furthest ahead and counts it at once", async () => {
  await addAsset(account, { valuationDate: latestCalendarDate() });
  expect((await account.get('/wealth/history')).data.points.at(-1).netWorth).toBe('1000.00');
});
