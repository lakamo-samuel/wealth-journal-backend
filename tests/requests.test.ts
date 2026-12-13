import { expect, it } from 'vitest';

import { request, useApi } from './helpers.js';

useApi();

it('answers malformed JSON with a 400', async () => {
  expect(await request('POST', '/auth/login', '{bad')).toMatchObject({ status: 400, error: { code: 'INVALID_REQUEST' } });
});

it('answers an unknown route with a 404', async () => {
  expect(await request('GET', '/nothing-here')).toMatchObject({ status: 404, error: { code: 'NOT_FOUND' } });
});

// Last: it uses up this file's sign-in allowance.
it('limits repeated sign-in attempts with a readable error', async () => {
  let response = await request('POST', '/auth/login', {});
  for (let count = 0; count < 20 && response.status !== 429; count += 1) response = await request('POST', '/auth/login', {});
  expect(response).toMatchObject({ status: 429, error: { code: 'RATE_LIMITED' } });
});
