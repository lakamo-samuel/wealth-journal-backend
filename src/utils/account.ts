import { eq } from 'drizzle-orm';

import { db } from '../database/index.js';
import { userSettings } from '../database/schema/users.js';
import { HttpError } from './http-error.js';

export async function getAccountCurrency(userId: string, executor: Pick<typeof db, 'select'> = db) {
  const [settings] = await executor
    .select({ currency: userSettings.currency })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (!settings) throw new HttpError(500, 'USER_SETTINGS_MISSING', 'Account settings are unavailable');
  return settings.currency;
}