import { Decimal } from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type FinancialPosition = {
  totalAssets: string;
  totalLiabilities: string;
  netWorth: string;
};

export function shouldApplyValuation(currentDate: string, candidateDate: string) {
  return candidateDate >= currentDate;
}

function sum(values: readonly string[]) {
  return values.reduce((total, value) => total.plus(new Decimal(value)), new Decimal(0));
}

export function asMoney(value: Decimal) {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function calculateFinancialPosition(assetValues: readonly string[], liabilityValues: readonly string[]): FinancialPosition {
  const totalAssets = sum(assetValues);
  const totalLiabilities = sum(liabilityValues);

  return {
    totalAssets: asMoney(totalAssets),
    totalLiabilities: asMoney(totalLiabilities),
    netWorth: asMoney(totalAssets.minus(totalLiabilities)),
  };
}

export function calculateGoalProgress(netWorthValue: string, goalValue: string) {
  const netWorth = new Decimal(netWorthValue);
  const goal = new Decimal(goalValue);

  if (!goal.isFinite() || goal.lte(0)) {
    throw new RangeError('Wealth goal must be greater than zero');
  }

  return {
    percentage: netWorth.div(goal).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    remaining: asMoney(Decimal.max(goal.minus(netWorth), 0)),
    exceeded: netWorth.gte(goal),
  };
}

export function calculateLiabilityBalance(balanceValue: string, paymentValue: string) {
  const balance = new Decimal(balanceValue);
  const payment = new Decimal(paymentValue);

  if (!balance.isFinite() || balance.lt(0)) {
    throw new RangeError('Liability balance cannot be negative');
  }
  if (!payment.isFinite() || payment.lte(0)) {
    throw new RangeError('Payment must be greater than zero');
  }
  if (payment.gt(balance)) {
    throw new RangeError('Payment cannot exceed the outstanding balance');
  }

  return asMoney(balance.minus(payment));
}
