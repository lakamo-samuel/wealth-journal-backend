import { eq } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { userSettings } from '../../database/schema/users.js';
import { HttpError } from '../../utils/http-error.js';
import type { AccountCurrencyInput } from './settings.schemas.js';

export async function getAccountSettings(userId: string) {
  const [settings] = await db
    .select({ currency: userSettings.currency, updatedAt: userSettings.updatedAt })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (!settings) throw new HttpError(500, 'USER_SETTINGS_MISSING', 'Account settings are unavailable');
  return settings;
}

export async function updateAccountCurrency(userId: string, input: AccountCurrencyInput) {
  return db.transaction(async (transaction) => {
    const [settings] = await transaction
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .for('update')
      .limit(1);
    if (!settings) throw new HttpError(500, 'USER_SETTINGS_MISSING', 'Account settings are unavailable');

    const [updated] = await transaction
      .update(userSettings)
      .set({ currency: input.currency, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId))
      .returning({ currency: userSettings.currency, updatedAt: userSettings.updatedAt });

    return updated;
  });
}
