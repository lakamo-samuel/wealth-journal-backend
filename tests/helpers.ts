import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll } from 'vitest';

import { app } from '../src/app.js';
import { sql } from '../src/database/index.js';
import { register } from '../src/modules/auth/auth.service.js';

export const password = 'correct horse battery';

let baseUrl: string;

/** Starts the API on a free port for the current test file. */
export function useApi() {
  let server: ReturnType<typeof app.listen>;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await sql.end();
  });
}

// Response bodies are checked by each test, so `data` is left untyped.
type ApiResponse = { status: number; data: any; error?: { code: string; message: string } };

export async function request(method: string, path: string, body?: unknown, token?: string): Promise<ApiResponse> {
  const response = await fetch(baseUrl + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    // A string is sent untouched so that malformed JSON can be tested.
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  return { status: response.status, data: json.data, error: json.error };
}

/** The server's address without /api/v1, for pages served outside the API. */
export const apiOrigin = () => baseUrl.replace(/\/api\/v1$/, '');

export const refresh = (refreshToken: string) => request('POST', '/auth/refresh', { refreshToken });
export const login = (email: string, withPassword = password) =>
  request('POST', '/auth/login', { email, password: withPassword });

export const uniqueEmail = () => `${randomUUID()}@example.com`;

/** Creates an account without using the HTTP route, which is rate limited, and returns a signed-in client. */
export async function createAccount(displayName = 'Test User') {
  const { user, tokens } = await register({ email: uniqueEmail(), password, displayName });
  const send = (method: string) => (path: string, body?: unknown) => request(method, path, body, tokens.accessToken);
  return { user, tokens, get: send('GET'), post: send('POST'), patch: send('PATCH'), delete: send('DELETE') };
}

export type Account = Awaited<ReturnType<typeof createAccount>>;

export async function addAsset(account: Account, fields: Record<string, unknown> = {}) {
  const { data } = await account.post('/assets', {
    category: 'livestock',
    name: 'Goats',
    acquisitionCost: '100.00',
    currentValue: '1000.00',
    valuationDate: daysFromToday(0),
    ...fields,
  });
  return data;
}

export async function addLiability(account: Account, originalAmount = '500.00') {
  const { data } = await account.post('/liabilities', { name: 'Loan', originalAmount });
  return data;
}

export function daysFromToday(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
