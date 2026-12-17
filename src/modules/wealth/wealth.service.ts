import { and, asc, eq, inArray, isNull, lte } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { assets, financialActivities, liabilities, wealthMilestones } from '../../database/schema/financial.js';
import { createCurrencyConverter } from '../../domain/financial/exchange-rates.js';
import { replayFinancialHistory } from '../../domain/financial/history.js';
import { calculateFinancialPosition } from '../../domain/financial/money.js';
import { getAccountCurrency } from '../../utils/account.js';
import { markReachedChallengeGoals } from '../challenges/challenges.service.js';
import { latestCalendarDate } from '../../utils/date.js';

/** Net worth and totals, and records any goal or challenge reached along the way. */
export async function getWealthSummary(userId: string) {
  const summary = await calculateWealthSummary(userId);
  await grantReachedMilestones(userId, summary.currency, summary.netWorth);
  await markReachedChallengeGoals(userId, summary.currency, summary.netWorth);
  return summary;
}

/** Net worth and totals, without recording anything. */
export async function calculateWealthSummary(userId: string) {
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

  const { convert, rateDate } = await createCurrencyConverter(
    currency,
    [...assetRows, ...liabilityRows].map((row) => row.currency)
  );
  const position = calculateFinancialPosition(
    assetRows.map((row) => convert(row.value, row.currency)),
    liabilityRows.map((row) => convert(row.value, row.currency))
  );
  return { currency, conversionRateDate: rateDate, ...position };
}

async function grantReachedMilestones(userId: string, currency: string, netWorth: string) {
  const pending = await db
    .select({ id: wealthMilestones.id, targetAmount: wealthMilestones.targetAmount, currency: wealthMilestones.currency })
    .from(wealthMilestones)
    .where(and(eq(wealthMilestones.userId, userId), isNull(wealthMilestones.rewardGrantedAt)));
  const { convertExact } = await createCurrencyConverter(currency, pending.map((milestone) => milestone.currency));
  const reachedIds = pending
    .filter((milestone) => convertExact(milestone.targetAmount, milestone.currency).lte(netWorth))
    .map((milestone) => milestone.id);
  if (!reachedIds.length) return;

  const now = new Date();
  await db
    .update(wealthMilestones)
    .set({ achievedAt: now, rewardGrantedAt: now, updatedAt: now })
    .where(and(inArray(wealthMilestones.id, reachedIds), isNull(wealthMilestones.rewardGrantedAt)));
}

export async function getWealthHistory(userId: string) {
  const currency = await getAccountCurrency(userId);
  const endOfToday = new Date(`${latestCalendarDate()}T23:59:59.999Z`);
  const events = await db
    .select()
    .from(financialActivities)
    .where(and(eq(financialActivities.userId, userId), lte(financialActivities.occurredAt, endOfToday)))
    .orderBy(asc(financialActivities.createdAt));

  const { convert, rateDate } = await createCurrencyConverter(currency, events.map((event) => event.currency));

  return { currency, conversionRateDate: rateDate, points: replayFinancialHistory(events, convert) };
}
