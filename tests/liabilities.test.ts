import { beforeEach, describe, expect, it } from 'vitest';

import { addLiability, createAccount, daysFromToday, useApi, type Account } from './helpers.js';

useApi();

let account: Account;
let path: string;
beforeEach(async () => {
  account = await createAccount();
  path = `/liabilities/${(await addLiability(account)).id}`;
});

const pay = (amount: string, paidAt = daysFromToday(0)) => account.post(`${path}/payments`, { amount, paidAt });
const balance = async () => (await account.get(path)).data.outstandingBalance;

describe('payments', () => {
  it('reduces the balance and records the payment', async () => {
    const response = await pay('100.10');
    expect(response).toMatchObject({ status: 201, data: { payment: { amount: '100.10' }, liability: { outstandingBalance: '399.90' } } });
    expect((await account.get(`${path}/history`)).data).toHaveLength(1);
  });

  it('rejects a payment above the balance without changing anything', async () => {
    expect(await pay('500.01')).toMatchObject({ status: 422, error: { code: 'INVALID_LIABILITY_PAYMENT' } });
    expect(await balance()).toBe('500.00');
    expect((await account.get(`${path}/history`)).data).toEqual([]);
  });

  it('rejects a future payment without changing the balance', async () => {
    expect(await pay('100.00', daysFromToday(2))).toMatchObject({ status: 400, error: { code: 'VALIDATION_ERROR' } });
    expect(await balance()).toBe('500.00');
  });

  it('counts every payment when several arrive together', async () => {
    const responses = await Promise.all(Array.from({ length: 6 }, () => pay('100.00')));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 201, 201, 201, 201, 422]);
    expect(await balance()).toBe('0.00');
  });
});

it('accepts a due date in the future', async () => {
  const dueAt = daysFromToday(90);
  expect(await account.patch(path, { dueAt })).toMatchObject({ status: 200, data: { dueAt } });
});

it('allows a fully paid liability to be edited', async () => {
  await pay('500.00');
  const response = await account.patch(path, { name: 'Paid loan', outstandingBalance: '0.00' });
  expect(response).toMatchObject({ status: 200, data: { name: 'Paid loan', outstandingBalance: '0.00' } });
});

it('removes an archived liability from the list', async () => {
  expect((await account.delete(path)).status).toBe(200);
  expect((await account.get('/liabilities')).data).toEqual([]);
});

it('hides liabilities from other accounts', async () => {
  const stranger = await createAccount();
  expect((await stranger.get('/liabilities')).data).toEqual([]);
  expect((await stranger.get(path)).status).toBe(404);
  expect((await stranger.get(`${path}/history`)).status).toBe(404);
  expect((await stranger.patch(path, { name: 'Mine' })).status).toBe(404);
  expect((await stranger.delete(path)).status).toBe(404);
  expect((await stranger.post(`${path}/payments`, { amount: '1.00', paidAt: daysFromToday(0) })).status).toBe(404);
  expect(await balance()).toBe('500.00');
});
