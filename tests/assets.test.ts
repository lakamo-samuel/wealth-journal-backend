import { beforeEach, describe, expect, it } from 'vitest';

import { addAsset, createAccount, daysFromToday, useApi, type Account } from './helpers.js';

useApi();

let account: Account;
beforeEach(async () => {
  account = await createAccount();
});

describe('editing an asset', () => {
  it('keeps other details and records no valuation when only the name changes', async () => {
    const asset = await addAsset(account, { quantity: 5, attributes: { species: 'goats' } });
    const { data } = await account.patch(`/assets/${asset.id}`, { name: 'Herd' });

    expect(data).toMatchObject({ name: 'Herd', quantity: 5, currentValue: '1000.00', attributes: { species: 'goats' } });
    expect((await account.get(`/assets/${asset.id}/history`)).data).toHaveLength(1);
  });

  it('clears optional details that are set to null', async () => {
    const asset = await addAsset(account, { notes: 'North field', acquiredAt: daysFromToday(-9) });
    const { data } = await account.patch(`/assets/${asset.id}`, { notes: null, acquiredAt: null });
    expect(data).toMatchObject({ notes: null, acquiredAt: null });
  });

  it('applies a new valuation but keeps the current value when an older one is added', async () => {
    const asset = await addAsset(account, { valuationDate: daysFromToday(-5) });
    const path = `/assets/${asset.id}`;

    await account.patch(path, { currentValue: '1200.00', valuationDate: daysFromToday(0) });
    await account.patch(path, { currentValue: '900.00', valuationDate: daysFromToday(-3) });

    expect((await account.get(path)).data.currentValue).toBe('1200.00');
    const history = (await account.get(`${path}/history`)).data;
    expect(history.map((item: { value: string }) => item.value)).toEqual(['1000.00', '900.00', '1200.00']);
  });

  it.each([
    ['an empty update', {}],
    ['a quantity too large to store', { quantity: 99_999_999_999 }],
    ['a negative value', { currentValue: '-1.00' }],
    ['a valuation date without a value', { valuationDate: '2026-01-01' }],
    ['a future valuation', { currentValue: '1.00', valuationDate: daysFromToday(2) }],
  ])('rejects %s', async (_name, body) => {
    const asset = await addAsset(account);
    expect(await account.patch(`/assets/${asset.id}`, body)).toMatchObject({ status: 400, error: { code: 'VALIDATION_ERROR' } });
  });
});

it('removes an archived asset from the list', async () => {
  const asset = await addAsset(account);
  expect((await account.delete(`/assets/${asset.id}`)).status).toBe(200);
  expect((await account.get(`/assets/${asset.id}`)).status).toBe(404);
  expect((await account.get('/assets')).data).toEqual([]);
});

it('hides assets from other accounts', async () => {
  const asset = await addAsset(account);
  const stranger = await createAccount();
  const path = `/assets/${asset.id}`;

  expect((await stranger.get('/assets')).data).toEqual([]);
  expect((await stranger.get(path)).status).toBe(404);
  expect((await stranger.get(`${path}/history`)).status).toBe(404);
  expect((await stranger.patch(path, { name: 'Mine' })).status).toBe(404);
  expect((await stranger.delete(path)).status).toBe(404);
  expect((await account.get(path)).data.name).toBe('Goats');
});
