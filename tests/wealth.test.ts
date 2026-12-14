import { beforeEach, describe, expect, it } from 'vitest';

import { addAsset, addLiability, createAccount, daysFromToday, useApi, type Account } from './helpers.js';
import { testRate } from './network.setup.js';

useApi();

let account: Account;
beforeEach(async () => {
  account = await createAccount();
});

const summary = async () => (await account.get('/wealth/summary')).data;

async function expectNetWorth(netWorth: string) {
  expect((await summary()).netWorth).toBe(netWorth);
  // The history must always end at the figure shown on the Overview.
  expect((await account.get('/wealth/history')).data.points.at(-1).netWorth).toBe(netWorth);
}

describe('net worth and history', () => {
  it('agree after backdated payments and balance edits', async () => {
    await addAsset(account);
    const path = `/liabilities/${(await addLiability(account)).id}`;
    await expectNetWorth('500.00');

    await account.post(`${path}/payments`, { amount: '50.00', paidAt: daysFromToday(-4) });
    await expectNetWorth('550.00');

    await account.patch(path, { outstandingBalance: '300.00' });
    await account.post(`${path}/payments`, { amount: '20.00', paidAt: daysFromToday(-2) });
    await expectNetWorth('720.00');
  });

  it('return to zero when a record is archived the day it was added', async () => {
    const asset = await addAsset(account);
    await account.delete(`/assets/${asset.id}`);
    await expectNetWorth('0.00');
  });

  it('are converted when the account currency changes', async () => {
    await addAsset(account);
    await account.patch('/settings', { currency: 'USD' });

    expect(await summary()).toMatchObject({ currency: 'USD', conversionRateDate: '2026-01-02' });
    await expectNetWorth((1000 * testRate).toFixed(2));
    expect((await account.get('/assets')).data[0]).toMatchObject({ currency: 'NGN', currentValue: '1000.00', displayCurrentValue: '500.00' });
  });
});

describe('milestones', () => {
  const addMilestone = async (targetAmount: string) => (await account.post('/milestones', { title: 'Goal', targetAmount })).data;

  it('track progress and lock the target once achieved', async () => {
    await addAsset(account);
    const milestone = await addMilestone('2000.00');
    const path = `/milestones/${milestone.id}`;
    expect(milestone.progress).toMatchObject({ percentage: '50.00', remaining: '1000.00', achieved: false });

    const achieved = (await account.patch(path, { targetAmount: '800.00' })).data;
    expect(achieved.progress).toMatchObject({ percentage: '100.00', achieved: true });
    expect((await account.patch(path, { targetAmount: '5000.00' })).status).toBe(409);
    expect((await account.patch(path, { title: 'Renamed' })).data.title).toBe('Renamed');
  });

  it('are marked as celebrated once, by their owner, after being achieved', async () => {
    const pending = await addMilestone('2000.00');
    await addAsset(account);
    const achieved = await addMilestone('800.00');
    const stranger = await createAccount();
    const celebratedAt = async (id: string) =>
      (await account.get('/milestones')).data.find((milestone: { id: string }) => milestone.id === id).celebratedAt;

    await stranger.post(`/milestones/${achieved.id}/celebrated`);
    expect(await celebratedAt(achieved.id)).toBeNull();

    expect((await account.post(`/milestones/${achieved.id}/celebrated`)).status).toBe(204);
    const first = await celebratedAt(achieved.id);
    expect(first).toEqual(expect.any(String));
    await account.post(`/milestones/${achieved.id}/celebrated`);
    expect(await celebratedAt(achieved.id)).toBe(first);

    await account.post(`/milestones/${pending.id}/celebrated`);
    expect(await celebratedAt(pending.id)).toBeNull();
  });

  it('keep the target currency when only the title changes', async () => {
    const milestone = await addMilestone('2000.00');
    await account.patch('/settings', { currency: 'USD' });
    const { data } = await account.patch(`/milestones/${milestone.id}`, { title: 'Renamed' });
    expect(data).toMatchObject({ currency: 'NGN', targetAmount: '2000.00' });
  });

  it('are hidden from other accounts', async () => {
    const path = `/milestones/${(await addMilestone('2000.00')).id}`;
    const stranger = await createAccount();
    expect((await stranger.get('/milestones')).data).toEqual([]);
    expect((await stranger.patch(path, { title: 'Mine' })).status).toBe(404);
    expect((await stranger.delete(path)).status).toBe(404);
    expect((await account.delete(path)).status).toBe(204);
  });
});
