import { describe, expect, it } from 'vitest';

import {
  calculateFinancialPosition,
  calculateGoalProgress,
  calculateLiabilityBalance,
  shouldApplyValuation,
} from './money.js';

describe('calculateFinancialPosition', () => {
  it('sums exact decimal values without floating-point drift', () => {
    expect(calculateFinancialPosition(['0.10', '0.20', '10000000000000000.01'], ['0.11'])).toEqual({
      totalAssets: '10000000000000000.31',
      totalLiabilities: '0.11',
      netWorth: '10000000000000000.20',
    });
  });

  it('supports negative net worth', () => {
    expect(calculateFinancialPosition(['100.00'], ['125.50']).netWorth).toBe('-25.50');
  });
});

describe('calculateGoalProgress', () => {
  it('keeps negative progress and reports the full remaining amount', () => {
    expect(calculateGoalProgress('-250.00', '1000.00')).toEqual({
      percentage: '-25.00',
      remaining: '1250.00',
      exceeded: false,
    });
  });

  it('reports an exceeded goal without negative remaining balance', () => {
    expect(calculateGoalProgress('1250.00', '1000.00')).toEqual({
      percentage: '125.00',
      remaining: '0.00',
      exceeded: true,
    });
  });

  it('rejects a non-positive goal', () => {
    expect(() => calculateGoalProgress('100.00', '0.00')).toThrow(RangeError);
  });
});

describe('calculateLiabilityBalance', () => {
  it('allows full and partial repayments', () => {
    expect(calculateLiabilityBalance('1000.00', '250.25')).toBe('749.75');
    expect(calculateLiabilityBalance('1000.00', '1000.00')).toBe('0.00');
  });

  it('rejects overpayment', () => {
    expect(() => calculateLiabilityBalance('100.00', '100.01')).toThrow(RangeError);
  });
});

describe('shouldApplyValuation', () => {
  it('keeps backdated valuations in history without replacing the current value', () => {
    expect(shouldApplyValuation('2026-04-15', '2026-03-31')).toBe(false);
    expect(shouldApplyValuation('2026-04-15', '2026-04-15')).toBe(true);
  });
});