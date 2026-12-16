import { vi } from 'vitest';

const realFetch = globalThis.fetch;

export type SentPush = { to: string; title: string; body: string; data: { url: string } };
/** Every notification sent to Expo's push service during the tests. */
export const sentPushes: SentPush[] = [];

/** One unit of the base currency is always worth 0.5 of the quote currency. */
export const testRate = 0.5;

// Only the API under test may be reached. Exchange rates are fixed and everything else is refused.
vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.hostname === 'api.frankfurter.dev') {
    const base = url.searchParams.get('base');
    const quote = url.searchParams.get('quotes');
    return Response.json([{ date: '2026-01-02', base, quote, rate: testRate }]);
  }
  if (url.hostname === 'exp.host') {
    const messages = JSON.parse(String(init?.body)) as SentPush[];
    sentPushes.push(...messages);
    return Response.json({ data: messages.map(() => ({ status: 'ok', id: 'test' })) });
  }
  throw new Error(`Unexpected network request to ${url.hostname}`);
});
