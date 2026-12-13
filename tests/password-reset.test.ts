import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sendPasswordResetCode } from '../src/modules/auth/password-reset-email.js';
import { createAccount, login, refresh, request, uniqueEmail, useApi } from './helpers.js';

vi.mock('../src/modules/auth/password-reset-email.js', () => ({
  sendPasswordResetCode: vi.fn(async () => undefined),
  sendPasswordChangedNotice: vi.fn(async () => undefined),
}));

useApi();

beforeEach(() => vi.clearAllMocks());

async function requestResetCode(email: string) {
  expect((await request('POST', '/auth/forgot-password', { email })).status).toBe(202);
  await vi.waitFor(() => expect(sendPasswordResetCode).toHaveBeenCalledOnce());
  return vi.mocked(sendPasswordResetCode).mock.calls[0][1];
}

describe('password reset', () => {
  it('changes the password once and signs out existing sessions', async () => {
    const { user, tokens } = await createAccount();
    const reset = { email: user.email, code: await requestResetCode(user.email), password: 'a brand new password' };

    expect((await request('POST', '/auth/reset-password', reset)).status).toBe(200);
    expect((await refresh(tokens.refreshToken)).status).toBe(401);
    expect((await login(user.email)).status).toBe(401);
    expect((await login(user.email, reset.password)).status).toBe(200);
    expect((await request('POST', '/auth/reset-password', reset)).status).toBe(400);
  });

  it('stops accepting the correct code after five wrong attempts', async () => {
    const { user } = await createAccount();
    const code = await requestResetCode(user.email);
    const wrongCode = code === '00000000' ? '00000001' : '00000000';
    const attempt = (value: string) => request('POST', '/auth/reset-password', { email: user.email, code: value, password: 'a brand new password' });

    for (let count = 0; count < 5; count += 1) expect((await attempt(wrongCode)).status).toBe(400);
    expect((await attempt(code)).status).toBe(400);
  });

  it('does not reveal that an email is unknown', async () => {
    expect((await request('POST', '/auth/forgot-password', { email: uniqueEmail() })).status).toBe(202);
    expect(sendPasswordResetCode).not.toHaveBeenCalled();
  });
});
