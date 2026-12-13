import { eq } from 'drizzle-orm';

import { db } from '../database/index.js';
import { userSettings } from '../database/schema/users.js';
import { HttpError } from './http-error.js';

/** Access tokens outlive a deleted account by a few minutes. A 401 makes the app sign out. */
export function requireAccount<T>(record: T | undefined): T {
  if (!record) throw new HttpError(401, 'ACCOUNT_NOT_FOUND', 'This account no longer exists');
  return record;
}

export async function getAccountCurrency(userId: string, executor: Pick<typeof db, 'select'> = db) {
  const [settings] = await executor
    .select({ currency: userSettings.currency })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  return requireAccount(settings).currency;
}
