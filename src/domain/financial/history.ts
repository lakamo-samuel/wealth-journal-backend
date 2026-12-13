import { Decimal } from 'decimal.js';

import type { financialActivities } from '../../database/schema/financial.js';
import { calculateFinancialPosition, type FinancialPosition } from './money.js';

export type HistoryEvent = Pick<
  typeof financialActivities.$inferSelect,
  'type' | 'amount' | 'currency' | 'assetId' | 'liabilityId' | 'details' | 'occurredAt'
>;
type Holding = { amount: Decimal; currency: string | null };
type Convert = (amount: string, currency: string | null) => string;

/**
 * Replays activity into one closing position per day. Events must be in the order they were recorded.
 *
 * User-dated events are stored at noon UTC while the rest keep their real time, so time of day says
 * nothing about order: events on the same day are replayed in the order they were recorded.
 * Liability events are applied as changes rather than absolute balances, so a backdated payment
 * still leaves the final balance equal to the stored outstanding balance.
 */
export function replayFinancialHistory(events: readonly HistoryEvent[], convert: Convert) {
  const assets = new Map<string, Holding>();
  const liabilities = new Map<string, Holding>();
  const archivedIds = new Set<string>();
  const positions = new Map<string, FinancialPosition>();

  const eventsByDay = events
    .map((event) => ({ event, day: event.occurredAt.toISOString().slice(0, 10) }))
    .sort((left, right) => left.day.localeCompare(right.day));

  for (const { event, day } of eventsByDay) {
    const holdingId = event.assetId ?? event.liabilityId;
    if (!holdingId || archivedIds.has(holdingId)) continue;

    const { currency } = event;
    const amount = new Decimal(event.amount ?? 0);
    const changeLiability = (change: Decimal) => {
      const balance = liabilities.get(holdingId)?.amount ?? new Decimal(0);
      liabilities.set(holdingId, { amount: balance.plus(change), currency });
    };

    switch (event.type) {
      case 'asset_created':
      case 'asset_valuation_updated':
        assets.set(holdingId, { amount, currency });
        break;
      case 'liability_created':
        changeLiability(amount);
        break;
      case 'liability_updated':
        changeLiability(amount.minus(String(event.details.previousBalance)));
        break;
      case 'liability_payment':
        changeLiability(amount.negated());
        break;
      case 'asset_archived':
      case 'liability_archived':
        assets.delete(holdingId);
        liabilities.delete(holdingId);
        archivedIds.add(holdingId);
        break;
    }

    positions.set(day, calculateFinancialPosition(convertHoldings(assets, convert), convertHoldings(liabilities, convert)));
  }

  return [...positions].map(([day, position]) => ({ date: `${day}T12:00:00.000Z`, ...position }));
}

function convertHoldings(holdings: Map<string, Holding>, convert: Convert) {
  // A payment dated before its liability was recorded is held as a negative balance until then.
  return [...holdings.values()].map(({ amount, currency }) => convert(Decimal.max(amount, 0).toFixed(), currency));
}
