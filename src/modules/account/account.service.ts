import { eq } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { assets, assetValuations, financialActivities, liabilities, liabilityPayments, wealthMilestones } from '../../database/schema/financial.js';
import { users } from '../../database/schema/users.js';
import { getAccountCurrency, requireAccount } from '../../utils/account.js';
import type { UpdateProfileInput } from '../auth/auth.schemas.js';
import { safeUser } from '../auth/auth.service.js';

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const [user] = await db.update(users).set({ ...input, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  return safeUser(requireAccount(user));
}

/** Everything the account has recorded, including archived assets and liabilities. */
export async function exportAccount(userId: string) {
  const rowsOf = (table: FinancialTable) =>
    db.select().from(table).where(eq(table.userId, userId)).orderBy(table.createdAt);

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const { email, displayName, avatar, createdAt } = requireAccount(user);

  return {
    exportedAt: new Date(),
    account: { email, displayName, avatar, createdAt, currency: await getAccountCurrency(userId) },
    assets: await rowsOf(assets),
    assetValuations: await rowsOf(assetValuations),
    liabilities: await rowsOf(liabilities),
    liabilityPayments: await rowsOf(liabilityPayments),
    milestones: await rowsOf(wealthMilestones),
    activities: await rowsOf(financialActivities),
  };
}

type FinancialTable =
  | typeof assets
  | typeof assetValuations
  | typeof liabilities
  | typeof liabilityPayments
  | typeof wealthMilestones
  | typeof financialActivities;
