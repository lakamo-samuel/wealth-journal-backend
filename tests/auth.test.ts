import { describe, expect, it } from 'vitest';

import { login as signIn } from '../src/modules/auth/auth.service.js';
import type { HttpError } from '../src/utils/http-error.js';
import { createAccount, login, password, refresh, request, uniqueEmail, useApi } from './helpers.js';

useApi();

describe('registration and sign-in', () => {
  it('registers an account, signs in regardless of email case and never returns the password hash', async () => {
    const email = uniqueEmail();
    const registered = await request('POST', '/auth/register', { email, password, displayName: 'Ada' });
    expect(registered.status).toBe(201);
    expect(registered.data.user).toEqual({ id: expect.any(String), email, displayName: 'Ada', avatar: expect.stringMatching(/^avatar-[1-8]$/) });

    expect((await login(email.toUpperCase())).status).toBe(200);
  });

  it('rejects an email that is already registered', async () => {
    const { user } = await createAccount();
    const response = await request('POST', '/auth/register', { email: user.email, password, displayName: 'Again' });
    expect(response).toMatchObject({ status: 409, error: { code: 'EMAIL_ALREADY_REGISTERED' } });
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await createAccount();
    const wrongPassword = await login(user.email, 'not the password');
    expect(wrongPassword).toMatchObject({ status: 401, error: { code: 'INVALID_CREDENTIALS' } });
    expect(await login(uniqueEmail())).toEqual(wrongPassword);
  });
});

describe('sessions', () => {
  it('requires an access token and does not accept a refresh token in its place', async () => {
    const { tokens } = await createAccount();
    expect((await request('GET', '/assets')).status).toBe(401);
    expect((await request('GET', '/assets', undefined, tokens.refreshToken)).status).toBe(401);
  });

  it('ends the whole session when a used refresh token is presented again', async () => {
    const { tokens } = await createAccount();
    const rotated = await refresh(tokens.refreshToken);
    expect(rotated.status).toBe(200);

    expect((await refresh(tokens.refreshToken)).status).toBe(401);
    expect((await refresh(rotated.data.tokens.refreshToken)).status).toBe(401);
  });

  it('revokes the refresh token on sign-out', async () => {
    const { tokens } = await createAccount();
    expect((await request('POST', '/auth/logout', { refreshToken: tokens.refreshToken })).status).toBeLessThan(300);
    expect((await refresh(tokens.refreshToken)).status).toBe(401);
  });
});

// Called directly rather than over HTTP, where the per-address sign-in limit would step in first.
describe('repeated wrong passwords', () => {
  const attempt = (email: string, withPassword: string) => signIn({ email, password: withPassword }).then(() => 'signed in', (error: HttpError) => error.code);

  it('lock the account for a while, and a correct password then still waits', async () => {
    const { user } = await createAccount();
    for (let tries = 0; tries < 5; tries += 1) expect(await attempt(user.email, 'not the password')).toBe('INVALID_CREDENTIALS');
    expect(await attempt(user.email, password)).toBe('ACCOUNT_LOCKED');
  });

  it('are forgotten after a successful sign-in', async () => {
    const { user } = await createAccount();
    for (let tries = 0; tries < 4; tries += 1) await attempt(user.email, 'not the password');
    expect(await attempt(user.email, password)).toBe('signed in');
    for (let tries = 0; tries < 4; tries += 1) await attempt(user.email, 'not the password');
    expect(await attempt(user.email, password)).toBe('signed in');
  });

  it('answer the same for an unknown email', async () => {
    expect(await attempt('nobody-here@example.com', 'whatever password')).toBe('INVALID_CREDENTIALS');
  });
});
