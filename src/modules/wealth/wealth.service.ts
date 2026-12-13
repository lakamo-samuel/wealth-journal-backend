import { and, asc, eq, isNull, lte } from 'drizzle-orm';
import { Decimal } from 'decimal.js';

import { db } from '../../database/index.js';
import { assets, financialActivities, liabilities, wealthMilestones } from '../../database/schema/financial.js';
import { getAccountCurrency } from '../../utils/account.js';
import { HttpError } from '../../utils/http-error.js';
import { calculateFinancialPosition, calculateGoalProgress } from '../../domain/financial/money.js';
import { getConversionFactorsTo } from '../../domain/financial/exchange-rates.js';

export async function getWealthSummary(userId: string) {
  const currency = await getAccountCurrency(userId);

  const [assetRows, liabilityRows] = await Promise.all([
    db
      .select({ value: assets.currentValue, currency: assets.currency })
      .from(assets)
      .where(and(eq(assets.userId, userId), isNull(assets.archivedAt))),
    db
      .select({ value: liabilities.outstandingBalance, currency: liabilities.currency })
      .from(liabilities)
      .where(and(eq(liabilities.userId, userId), isNull(liabilities.archivedAt))),
  ]);

  const sourceCurrencies = [...assetRows, ...liabilityRows].map((row) => row.currency);
  const factors = await getConversionFactorsTo(currency, sourceCurrencies);
  const conversionRateDate = Object.values(factors).map((factor) => factor.date).filter(Boolean).sort().at(0) ?? null;

  const position = calculateFinancialPosition(
    assetRows.map((row) => new Decimal(row.value).times(factors[row.currency]!.rate).toDecimalPlaces(2).toFixed(2)),
    liabilityRows.map((row) => new Decimal(row.value).times(factors[row.currency]!.rate).toDecimalPlaces(2).toFixed(2))
  );

  const milestoneRows = await db
    .select({ id: wealthMilestones.id, targetAmount: wealthMilestones.targetAmount, currency: wealthMilestones.currency, rewardGrantedAt: wealthMilestones.rewardGrantedAt })
    .from(wealthMilestones)
    .where(eq(wealthMilestones.userId, userId));
  const milestoneFactors = await getConversionFactorsTo(currency, milestoneRows.map((milestone) => milestone.currency));
  const achievedAt = new Date();
  await Promise.all(milestoneRows.filter((milestone) => {
    const targetInBase = new Decimal(milestone.targetAmount).times(milestoneFactors[milestone.currency]!.rate);
    return !milestone.rewardGrantedAt && targetInBase.lte(position.netWorth);
  }).map((milestone) => db
    .update(wealthMilestones)
    .set({ achievedAt, rewardGrantedAt: achievedAt, updatedAt: achievedAt })
    .where(eq(wealthMilestones.id, milestone.id))));

  return {
    currency,
    conversionRateDate,
    ...position,
    goal: null,
    goalProgress: null,
  };
}

export async function getWealthHistory(userId: string) {
  const currency = await getAccountCurrency(userId);
  const endOfTodayUtc = new Date();
  endOfTodayUtc.setUTCHours(23, 59, 59, 999);
  const events = await db
    .select()
    .from(financialActivities)
    .where(and(eq(financialActivities.userId, userId), lte(financialActivities.occurredAt, endOfTodayUtc)))
    .orderBy(asc(financialActivities.occurredAt), asc(financialActivities.createdAt));

  const sourceCurrencies = events.flatMap((event) => event.currency ? [event.currency] : []);
  const factors = await getConversionFactorsTo(currency, sourceCurrencies);
  const rateDates = Object.values(factors).map((factor) => factor.date).filter(Boolean);
  const conversionRateDate = rateDates.length ? rateDates.sort().at(0)! : null;
  const toBase = (amount: string, source: string | null) =>
    new Decimal(amount).times(factors[source ?? currency]?.rate ?? 1).toDecimalPlaces(2);

  const assetValues = new Map<string, Decimal>();
  const liabilityValues = new Map<string, Decimal>();
  const points: { date: string; totalAssets: Decimal; totalLiabilities: Decimal; netWorth: Decimal }[] = [];
  let totalAssets = new Decimal(0);
  let totalLiabilities = new Decimal(0);

  for (const event of events) {
    if (event.assetId && event.type === 'asset_archived') {
      totalAssets = totalAssets.minus(assetValues.get(event.assetId) ?? 0);
      assetValues.delete(event.assetId);
    } else if (event.assetId && (event.type === 'asset_created' || event.type === 'asset_valuation_updated') && event.amount) {
      const nextValue = toBase(event.amount, event.currency);
      totalAssets = totalAssets.minus(assetValues.get(event.assetId) ?? 0).plus(nextValue);
      assetValues.set(event.assetId, nextValue);
    }

    if (event.liabilityId && event.type === 'liability_created' && event.amount) {
      const nextBalance = toBase(event.amount, event.currency);
      totalLiabilities = totalLiabilities.minus(liabilityValues.get(event.liabilityId) ?? 0).plus(nextBalance);
      liabilityValues.set(event.liabilityId, nextBalance);
    } else if (event.liabilityId && event.type === 'liability_updated' && event.amount) {
      const previousBalance = liabilityValues.get(event.liabilityId) ?? new Decimal(0);
      const nextBalance = toBase(event.amount, event.currency);
      totalLiabilities = totalLiabilities.minus(previousBalance).plus(nextBalance);
      liabilityValues.set(event.liabilityId, nextBalance);
    } else if (event.liabilityId && event.type === 'liability_archived') {
      totalLiabilities = totalLiabilities.minus(liabilityValues.get(event.liabilityId) ?? 0);
      liabilityValues.delete(event.liabilityId);
    } else if (event.liabilityId && event.type === 'liability_payment' && event.amount) {
      const balance = liabilityValues.get(event.liabilityId) ?? new Decimal(0);
      const paymentAmount = toBase(event.amount, event.currency);
      const nextBalance = Decimal.max(balance.minus(paymentAmount), 0);
      totalLiabilities = totalLiabilities.minus(balance).plus(nextBalance);
      liabilityValues.set(event.liabilityId, nextBalance);
    }

    points.push({
      date: event.occurredAt.toISOString(),
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets.minus(totalLiabilities),
    });
  }

  return {
    currency,
    conversionRateDate,
    points: points.map((position) => ({
      date: position.date,
      totalAssets: position.totalAssets.toDecimalPlaces(2).toFixed(2),
      totalLiabilities: position.totalLiabilities.toDecimalPlaces(2).toFixed(2),
      netWorth: position.netWorth.toDecimalPlaces(2).toFixed(2),
    })),
  };
}

export { calculateGoalProgress };
