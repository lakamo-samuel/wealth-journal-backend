import { Decimal } from 'decimal.js';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { wealthMilestones } from '../../database/schema/financial.js';
import { createCurrencyConverter } from '../../domain/financial/exchange-rates.js';
import { asMoney, calculateGoalProgress } from '../../domain/financial/money.js';
import { getAccountCurrency } from '../../utils/account.js';
import { HttpError } from '../../utils/http-error.js';
import { getWealthSummary } from '../wealth/wealth.service.js';
import type { CreateMilestoneInput, UpdateMilestoneInput } from './milestones.schemas.js';

export async function listMilestones(userId: string) {
  // The summary also grants any newly reached milestone, so it must be loaded before the milestones are read.
  const summary = await getWealthSummary(userId);
  const milestones = await db
    .select()
    .from(wealthMilestones)
    .where(eq(wealthMilestones.userId, userId))
    .orderBy(desc(wealthMilestones.createdAt));
  const { convertExact } = await createCurrencyConverter(summary.currency, milestones.map((milestone) => milestone.currency));

  return milestones.map((milestone) => {
    const target = convertExact(milestone.targetAmount, milestone.currency);
    const { percentage, remaining } = calculateGoalProgress(summary.netWorth, target.toString());

    return {
      ...milestone,
      progress: {
        currentAmount: summary.netWorth,
        targetAmount: asMoney(target),
        currency: summary.currency,
        percentage: asMoney(new Decimal(percentage).clamp(0, 100)),
        remaining,
        achieved: milestone.rewardGrantedAt !== null,
      },
      reward: {
        title: `${milestone.title} badge`,
        unlockedAt: milestone.rewardGrantedAt,
      },
    };
  });
}

async function getMilestone(userId: string, milestoneId: string) {
  const milestone = (await listMilestones(userId)).find((item) => item.id === milestoneId);
  if (!milestone) throw new HttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone was not found');
  return milestone;
}

export async function createMilestone(userId: string, input: CreateMilestoneInput) {
  const currency = await getAccountCurrency(userId);
  const [created] = await db
    .insert(wealthMilestones)
    .values({ ...input, userId, currency })
    .returning({ id: wealthMilestones.id });

  return getMilestone(userId, created.id);
}

export async function updateMilestone(userId: string, milestoneId: string, input: UpdateMilestoneInput) {
  const milestone = await getMilestone(userId, milestoneId);
  if (milestone.rewardGrantedAt && input.targetAmount !== undefined) {
    throw new HttpError(409, 'MILESTONE_REWARD_LOCKED', 'The target of an achieved milestone cannot be changed');
  }

  await db
    .update(wealthMilestones)
    .set({
      ...input,
      // A new target is entered in the current account currency.
      ...(input.targetAmount !== undefined ? { currency: milestone.progress.currency } : {}),
      updatedAt: new Date(),
    })
    .where(eq(wealthMilestones.id, milestoneId));

  return getMilestone(userId, milestoneId);
}

/** Remembers that the achievement was shown, so that it is celebrated once across all devices. */
export async function markMilestoneCelebrated(userId: string, milestoneId: string) {
  await db
    .update(wealthMilestones)
    .set({ celebratedAt: new Date() })
    .where(
      and(
        eq(wealthMilestones.id, milestoneId),
        eq(wealthMilestones.userId, userId),
        isNotNull(wealthMilestones.rewardGrantedAt),
        isNull(wealthMilestones.celebratedAt)
      )
    );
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
