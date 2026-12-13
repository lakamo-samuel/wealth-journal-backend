import { vi } from 'vitest';

const realFetch = globalThis.fetch;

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
  throw new Error(`Unexpected network request to ${url.hostname}`);
});
