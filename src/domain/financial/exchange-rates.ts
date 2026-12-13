import { Decimal } from 'decimal.js';

import { HttpError } from '../../utils/http-error.js';
import { asMoney } from './money.js';

type ExchangeRate = { rate: Decimal; date: string };
type CachedRate = ExchangeRate & { fetchedAt: number };
type FrankfurterRate = { date: string; base: string; quote: string; rate: number };

const cache = new Map<string, CachedRate>();
const freshDurationMs = 6 * 60 * 60 * 1000;
const staleDurationMs = 7 * 24 * 60 * 60 * 1000;

async function fetchExchangeRate(source: string, target: string): Promise<ExchangeRate> {
  let rows: FrankfurterRate[];
  try {
    const query = new URLSearchParams({ base: source, quotes: target });
    const response = await fetch(`https://api.frankfurter.dev/v2/rates?${query}`, {
      signal: AbortSignal.timeout(8_000),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Exchange rate request failed with status ${response.status}`);
    rows = await response.json() as FrankfurterRate[];
  } catch (error) {
    console.error(`Could not fetch the ${source} to ${target} exchange rate:`, error);
    throw new HttpError(503, 'EXCHANGE_RATE_UNAVAILABLE', 'Exchange rates are temporarily unavailable');
  }

  const row = rows.find((item) => item.quote === target);
  if (!row || !Number.isFinite(row.rate) || row.rate <= 0) {
    throw new HttpError(422, 'EXCHANGE_RATE_NOT_SUPPORTED', `A current ${source} to ${target} rate is not available`);
  }
  return { rate: new Decimal(String(row.rate)), date: row.date };
}

async function getExchangeRate(source: string, target: string): Promise<ExchangeRate> {
  const key = `${source}:${target}`;
  const cached = cache.get(key);
  const age = cached ? Date.now() - cached.fetchedAt : Infinity;
  if (cached && age < freshDurationMs) return cached;

  try {
    const exchangeRate = await fetchExchangeRate(source, target);
    cache.set(key, { ...exchangeRate, fetchedAt: Date.now() });
    return exchangeRate;
  } catch (error) {
    if (cached && age < staleDurationMs) return cached;
    throw error;
  }
}

/** Loads every rate needed to express the source currencies in the target currency. A null currency means the target. */
export async function createCurrencyConverter(target: string, sources: readonly (string | null)[]) {
  const foreignCurrencies = [...new Set(sources)].filter((source) => source !== null && source !== target) as string[];
  const rates = new Map(
    await Promise.all(foreignCurrencies.map(async (source) => [source, await getExchangeRate(source, target)] as const))
  );

  function convertExact(amount: string, source: string | null) {
    if (source === null || source === target) return new Decimal(amount);
    const exchangeRate = rates.get(source);
    if (!exchangeRate) throw new Error(`No ${source} to ${target} rate was loaded`);
    return new Decimal(amount).times(exchangeRate.rate);
  }

  return {
    convertExact,
    convert: (amount: string, source: string | null) => asMoney(convertExact(amount, source)),
    /** Date of the oldest rate in use, or null when nothing needs converting. */
    rateDate: [...rates.values()].map(({ date }) => date).sort()[0] ?? null,
  };
}
