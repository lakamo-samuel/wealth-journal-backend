import { and, desc, eq } from 'drizzle-orm';
import { Decimal } from 'decimal.js';

import { db } from '../../database/index.js';
import { wealthMilestones } from '../../database/schema/financial.js';
import { getWealthSummary } from '../wealth/wealth.service.js';
import { getConversionFactorsTo } from '../../domain/financial/exchange-rates.js';
import { HttpError } from '../../utils/http-error.js';
import type { CreateMilestoneInput, UpdateMilestoneInput } from './milestones.schemas.js';

export async function listMilestones(userId: string) {
  const summary = await getWealthSummary(userId);
  const rows = await db
    .select()
    .from(wealthMilestones)
    .where(eq(wealthMilestones.userId, userId))
    .orderBy(desc(wealthMilestones.createdAt));
  const factors = await getConversionFactorsTo(summary.currency, rows.map((row) => row.currency));

  return rows.map((milestone) => {
    const achievedAt = milestone.achievedAt;
    const rewardGrantedAt = milestone.rewardGrantedAt;
    const targetInBaseCurrency = new Decimal(milestone.targetAmount).times(factors[milestone.currency]!.rate);
    const percentage = new Decimal(summary.netWorth)
      .div(targetInBaseCurrency)
      .times(100)
      .clamp(0, 100)
      .toDecimalPlaces(2)
      .toFixed(2);
    const remaining = Decimal.max(targetInBaseCurrency.minus(summary.netWorth), 0)
      .toDecimalPlaces(2)
      .toFixed(2);

    return {
      ...milestone,
      progress: {
        currentAmount: summary.netWorth,
        targetAmount: targetInBaseCurrency.toDecimalPlaces(2).toFixed(2),
        currency: summary.currency,
        percentage,
        remaining,
        achieved: Boolean(rewardGrantedAt),
      },
      reward: {
        title: `${milestone.title} badge`,
        unlockedAt: rewardGrantedAt?.toISOString() ?? null,
      },
      achievedAt: achievedAt?.toISOString() ?? null,
      rewardGrantedAt: rewardGrantedAt?.toISOString() ?? null,
    };
  });
}

export async function createMilestone(userId: string, input: CreateMilestoneInput) {
  const summary = await getWealthSummary(userId);
  const reached = new Decimal(summary.netWorth).gte(input.targetAmount);
  const now = reached ? new Date() : null;
  const [created] = await db
    .insert(wealthMilestones)
    .values({
      userId,
      title: input.title,
      targetAmount: input.targetAmount,
      currency: summary.currency,
      targetDate: input.targetDate ?? null,
      achievedAt: now,
      rewardGrantedAt: now,
      updatedAt: now ?? new Date(),
    })
    .returning({ id: wealthMilestones.id });

  return (await listMilestones(userId)).find((milestone) => milestone.id === created.id)!;
}

export async function updateMilestone(userId: string, milestoneId: string, input: UpdateMilestoneInput) {
  const [foundMilestone] = await db
    .select()
    .from(wealthMilestones)
    .where(and(eq(wealthMilestones.id, milestoneId), eq(wealthMilestones.userId, userId)))
    .limit(1);
  if (!foundMilestone) {
    throw new HttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone was not found');
  }
  const summary = await getWealthSummary(userId);
  const [milestone] = await db
    .select()
    .from(wealthMilestones)
    .where(and(eq(wealthMilestones.id, milestoneId), eq(wealthMilestones.userId, userId)))
    .limit(1);
  if (!milestone) throw new HttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone was not found');
  if (milestone.rewardGrantedAt && input.targetAmount !== undefined) {
    throw new HttpError(409, 'MILESTONE_REWARD_LOCKED', 'The target of an achieved milestone cannot be changed');
  }

  const targetAmount = input.targetAmount ?? milestone.targetAmount;
  const targetCurrency = input.targetAmount === undefined ? milestone.currency : summary.currency;
  const factors = await getConversionFactorsTo(summary.currency, [targetCurrency]);
  const targetInBaseCurrency = new Decimal(targetAmount).times(factors[targetCurrency]!.rate);
  const reached = targetInBaseCurrency.lte(summary.netWorth);
  const now = reached ? new Date() : null;

  await db
    .update(wealthMilestones)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.targetAmount !== undefined ? { targetAmount: input.targetAmount, currency: summary.currency } : {}),
      ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
      ...(!milestone.rewardGrantedAt && reached ? { achievedAt: now, rewardGrantedAt: now } : {}),
      updatedAt: new Date(),
    })
    .where(eq(wealthMilestones.id, milestoneId));

  return (await listMilestones(userId)).find((item) => item.id === milestoneId)!;
}

export async function deleteMilestone(userId: string, milestoneId: string) {
  const [deleted] = await db
    .delete(wealthMilestones)
    .where(and(eq(wealthMilestones.id, milestoneId), eq(wealthMilestones.userId, userId)))
    .returning({ id: wealthMilestones.id });
  if (!deleted) {
    throw new HttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone was not found');
  }
}
