import { describe, expect, it } from 'vitest';

import { replayFinancialHistory, type HistoryEvent } from './history.js';

function event(type: HistoryEvent['type'], occurredAt: string, amount: string, details = {}): HistoryEvent {
  const isAsset = type.startsWith('asset');
  return {
    type,
    amount,
    currency: 'NGN',
    assetId: isAsset ? 'asset' : null,
    liabilityId: isAsset ? null : 'liability',
    details,
    occurredAt: new Date(occurredAt),
  };
}

const replay = (events: HistoryEvent[]) => replayFinancialHistory(events, (amount) => amount);

describe('replayFinancialHistory', () => {
  it('returns one closing position per day', () => {
    expect(replay([
      event('asset_created', '2026-04-01T12:00:00Z', '100.00'),
      event('asset_valuation_updated', '2026-04-01T12:00:00Z', '150.00'),
      event('liability_created', '2026-04-02T09:00:00Z', '40.00'),
    ])).toEqual([
      { date: '2026-04-01T12:00:00.000Z', totalAssets: '150.00', totalLiabilities: '0.00', netWorth: '150.00' },
      { date: '2026-04-02T12:00:00.000Z', totalAssets: '150.00', totalLiabilities: '40.00', netWorth: '110.00' },
    ]);
  });

  it('removes an asset archived in the morning of the day it was added', () => {
    const points = replay([
      event('asset_created', '2026-04-01T12:00:00Z', '100.00'),
      event('asset_archived', '2026-04-01T08:00:00Z', '100.00'),
    ]);
    expect(points.at(-1)?.totalAssets).toBe('0.00');
  });

  it('applies a same-day payment after a liability recorded in the afternoon', () => {
    const points = replay([
      event('liability_created', '2026-04-01T15:00:00Z', '500.00'),
      event('liability_payment', '2026-04-01T12:00:00Z', '100.00'),
    ]);
    expect(points.at(-1)?.totalLiabilities).toBe('400.00');
  });

  it('keeps payments dated before the liability was recorded or its balance edited', () => {
    const points = replay([
      event('liability_created', '2026-04-10T09:00:00Z', '500.00'),
      event('liability_payment', '2026-04-05T12:00:00Z', '50.00'),
      event('liability_updated', '2026-04-12T09:00:00Z', '300.00', { previousBalance: '450.00' }),
      event('liability_payment', '2026-04-11T12:00:00Z', '20.00'),
    ]);
    expect(points.map((point) => point.totalLiabilities)).toEqual(['0.00', '450.00', '430.00', '280.00']);
  });
});
