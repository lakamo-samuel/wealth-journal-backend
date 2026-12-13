import { Decimal } from 'decimal.js';

import { HttpError } from '../../utils/http-error.js';

type RateCacheEntry = { rate: Decimal; date: string; expiresAt: number; staleUntil: number };
type FrankfurterRate = { date: string; base: string; quote: string; rate: number };

const cache = new Map<string, RateCacheEntry>();
const cacheDurationMs = 6 * 60 * 60 * 1000;
const staleCacheDurationMs = 7 * 24 * 60 * 60 * 1000;

export async function getExchangeRates(base: string, quotes: string[]) {
  const normalizedBase = base.toUpperCase();
  const uniqueQuotes = [...new Set(quotes.map((quote) => quote.toUpperCase()))].filter((quote) => quote !== normalizedBase);
  const result: Record<string, { rate: Decimal; date: string }> = {
    [normalizedBase]: { rate: new Decimal(1), date: '' },
  };
  const missing: string[] = [];
  const stale = new Map<string, RateCacheEntry>();

  for (const quote of uniqueQuotes) {
    const entry = cache.get(`${normalizedBase}:${quote}`);
    if (entry && entry.expiresAt > Date.now()) result[quote] = { rate: entry.rate, date: entry.date };
    else {
      if (entry && entry.staleUntil > Date.now()) stale.set(quote, entry);
      missing.push(quote);
    }
  }

  if (!missing.length) return result;

  let response: Response;
  try {
    const query = new URLSearchParams({ base: normalizedBase, quotes: missing.join(',') });
    response = await fetch(`https://api.frankfurter.dev/v2/rates?${query}`, {
      signal: AbortSignal.timeout(8_000),
      headers: { accept: 'application/json' },
    });
  } catch {
    for (const [quote, entry] of stale) result[quote] = { rate: entry.rate, date: entry.date };
    if (stale.size === missing.length) return result;
    throw new HttpError(503, 'EXCHANGE_RATE_UNAVAILABLE', 'Exchange rates are temporarily unavailable');
  }

  if (!response.ok) {
    for (const [quote, entry] of stale) result[quote] = { rate: entry.rate, date: entry.date };
    if (stale.size === missing.length) return result;
    throw new HttpError(503, 'EXCHANGE_RATE_UNAVAILABLE', 'Exchange rates are temporarily unavailable');
  }

  let rows: FrankfurterRate[];
  try {
    rows = await response.json() as FrankfurterRate[];
  } catch {
    throw new HttpError(503, 'EXCHANGE_RATE_UNAVAILABLE', 'Exchange rates are temporarily unavailable');
  }
  const fetched = new Map(rows.map((row) => [row.quote.toUpperCase(), row]));
  for (const quote of missing) {
    const row = fetched.get(quote);
    if (!row || !Number.isFinite(row.rate) || row.rate <= 0) {
      const staleEntry = stale.get(quote);
      if (staleEntry) {
        result[quote] = { rate: staleEntry.rate, date: staleEntry.date };
        continue;
      }
      throw new HttpError(422, 'EXCHANGE_RATE_NOT_SUPPORTED', `A current ${normalizedBase} to ${quote} rate is not available`);
    }
    const rate = new Decimal(String(row.rate));
    const entry = { rate, date: row.date, expiresAt: Date.now() + cacheDurationMs, staleUntil: Date.now() + staleCacheDurationMs };
    cache.set(`${normalizedBase}:${quote}`, entry);
    result[quote] = { rate, date: row.date };
  }

  return result;
}

export async function convertMoney(amount: string, fromCurrency: string, toCurrency: string) {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return new Decimal(amount);
  const rates = await getExchangeRates(from, [to]);
  return new Decimal(amount).times(rates[to]!.rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function convertUsingRate(amount: string, rate: Decimal) {
  return new Decimal(amount).times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export async function getConversionFactorsTo(targetCurrency: string, sourceCurrencies: string[]) {
  const target = targetCurrency.toUpperCase();
  const sources = [...new Set(sourceCurrencies.map((currency) => currency.toUpperCase()))];
  const factors: Record<string, { rate: Decimal; date: string }> = {};
  await Promise.all(sources.map(async (source) => {
    if (source === target) {
      factors[source] = { rate: new Decimal(1), date: '' };
      return;
    }
    const rates = await getExchangeRates(source, [target]);
    factors[source] = rates[target]!;
  }));
  return factors;
}
