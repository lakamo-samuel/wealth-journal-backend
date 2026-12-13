import { and, desc, eq, isNull } from 'drizzle-orm';

import { calculateLiabilityBalance } from '../../domain/financial/money.js';
import { db } from '../../database/index.js';
import { financialActivities, liabilities, liabilityPayments } from '../../database/schema/financial.js';
import { getAccountCurrency } from '../../utils/account.js';
import { HttpError } from '../../utils/http-error.js';
import type { CreateLiabilityInput, PaymentInput, UpdateLiabilityInput } from './liabilities.schemas.js';

export async function listLiabilities(userId: string) {
  return db
    .select()
    .from(liabilities)
    .where(and(eq(liabilities.userId, userId), isNull(liabilities.archivedAt)))
    .orderBy(desc(liabilities.updatedAt));
}

export async function getLiability(userId: string, liabilityId: string) {
  const [liability] = await db
    .select()
    .from(liabilities)
    .where(and(eq(liabilities.id, liabilityId), eq(liabilities.userId, userId), isNull(liabilities.archivedAt)))
    .limit(1);

  if (!liability) throw new HttpError(404, 'LIABILITY_NOT_FOUND', 'Liability was not found');
  return liability;
}

export async function createLiability(userId: string, input: CreateLiabilityInput) {
  return db.transaction(async (transaction) => {
    const currency = await getAccountCurrency(userId, transaction);
    const [liability] = await transaction
      .insert(liabilities)
      .values({
        userId,
        name: input.name,
        currency,
        originalAmount: input.originalAmount,
        outstandingBalance: input.originalAmount,
        interestRate: input.interestRate ?? null,
        startedAt: input.startedAt ?? null,
        dueAt: input.dueAt ?? null,
        notes: input.notes ?? null,
      })
      .returning();

    await transaction.insert(financialActivities).values({
      userId,
      type: 'liability_created',
      description: `Recorded liability: ${liability.name}`,
      amount: liability.originalAmount,
      currency,
      liabilityId: liability.id,
    });

    return liability;
  });
}

export async function updateLiability(userId: string, liabilityId: string, input: UpdateLiabilityInput) {
  return db.transaction(async (transaction) => {
    const [liability] = await transaction
      .select()
      .from(liabilities)
      .where(and(eq(liabilities.id, liabilityId), eq(liabilities.userId, userId), isNull(liabilities.archivedAt)))
      .for('update')
      .limit(1);

    if (!liability) throw new HttpError(404, 'LIABILITY_NOT_FOUND', 'Liability was not found');

    const [updated] = await transaction
      .update(liabilities)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(liabilities.id, liabilityId))
      .returning();

    await transaction.insert(financialActivities).values({
      userId,
      type: 'liability_updated',
      description: `Updated liability: ${updated.name}`,
      amount: updated.outstandingBalance,
      currency: updated.currency,
      liabilityId,
      details: { previousBalance: liability.outstandingBalance, outstandingBalance: updated.outstandingBalance },
    });

    return updated;
  });
}

export async function archiveLiability(userId: string, liabilityId: string) {
  return db.transaction(async (transaction) => {
    const [liability] = await transaction
      .select()
      .from(liabilities)
      .where(and(eq(liabilities.id, liabilityId), eq(liabilities.userId, userId), isNull(liabilities.archivedAt)))
      .for('update')
      .limit(1);

    if (!liability) throw new HttpError(404, 'LIABILITY_NOT_FOUND', 'Liability was not found');

    const archivedAt = new Date();
    const [updated] = await transaction
      .update(liabilities)
      .set({ archivedAt, updatedAt: archivedAt })
      .where(eq(liabilities.id, liabilityId))
      .returning();

    await transaction.insert(financialActivities).values({
      userId,
      type: 'liability_archived',
      description: `Archived liability: ${liability.name}`,
      amount: liability.outstandingBalance,
      currency: liability.currency,
      liabilityId: liability.id,
      occurredAt: archivedAt,
    });

    return updated;
  });
}

export async function getLiabilityHistory(userId: string, liabilityId: string) {
  await getLiability(userId, liabilityId);
  return db
    .select()
    .from(liabilityPayments)
    .where(and(eq(liabilityPayments.userId, userId), eq(liabilityPayments.liabilityId, liabilityId)))
    .orderBy(liabilityPayments.paidAt, liabilityPayments.createdAt);
}

export async function recordPayment(userId: string, liabilityId: string, input: PaymentInput) {
  return db.transaction(async (transaction) => {
    const [liability] = await transaction
      .select()
      .from(liabilities)
      .where(and(eq(liabilities.id, liabilityId), eq(liabilities.userId, userId), isNull(liabilities.archivedAt)))
      .for('update')
      .limit(1);

    if (!liability) throw new HttpError(404, 'LIABILITY_NOT_FOUND', 'Liability was not found');

    let updatedBalance: string;
    try {
      updatedBalance = calculateLiabilityBalance(liability.outstandingBalance, input.amount);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new HttpError(422, 'INVALID_LIABILITY_PAYMENT', error.message);
      }
      throw error;
    }

    const [payment] = await transaction
      .insert(liabilityPayments)
      .values({
        userId,
        liabilityId,
        amount: input.amount,
        currency: liability.currency,
        paidAt: input.paidAt,
        notes: input.notes ?? null,
      })
      .returning();

    const [updated] = await transaction
      .update(liabilities)
      .set({ outstandingBalance: updatedBalance, updatedAt: new Date() })
      .where(eq(liabilities.id, liabilityId))
      .returning();

    await transaction.insert(financialActivities).values({
      userId,
      type: 'liability_payment',
      description: `Repayment recorded: ${liability.name}`,
      amount: input.amount,
      currency: liability.currency,
      liabilityId,
      occurredAt: new Date(`${input.paidAt}T12:00:00.000Z`),
      details: { remainingBalance: updatedBalance },
    });

    return { payment, liability: updated };
  });
}
