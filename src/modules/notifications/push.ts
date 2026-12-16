import { and, eq, inArray } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { pushTokens } from '../../database/schema/challenges.js';

export type PushMessage = { title: string; body: string; url: string };

const expoPushUrl = 'https://exp.host/--/api/v2/push/send';

/**
 * Sends a notification to every device of these people through Expo's push service.
 * It never throws: a notification is a courtesy, and failing to send one must not fail the action behind it.
 * Messages must not contain amounts, because lock screens are visible to others.
 */
export async function notify(userIds: readonly string[], message: PushMessage) {
  if (!userIds.length) return;
  try {
    const devices = await db.select().from(pushTokens).where(inArray(pushTokens.userId, [...userIds]));
    if (!devices.length) return;

    const response = await fetch(expoPushUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(devices.map(({ token }) => ({ to: token, title: message.title, body: message.body, data: { url: message.url }, sound: 'default' }))),
      signal: AbortSignal.timeout(8_000),
    });
    const result = (await response.json()) as { data?: { status: string; details?: { error?: string } }[] };

    // Expo reports uninstalled apps and expired tokens; those devices will never receive anything again.
    const goneTokens = (result.data ?? [])
      .map((ticket, index) => (ticket.details?.error === 'DeviceNotRegistered' ? devices[index]?.token : null))
      .filter((token): token is string => Boolean(token));
    if (goneTokens.length) await db.delete(pushTokens).where(inArray(pushTokens.token, goneTokens));
  } catch (error) {
    console.error('Push notification failed', error instanceof Error ? error.message : error);
  }
}

export async function savePushToken(userId: string, token: string) {
  // A phone that changes hands moves to the new account rather than notifying the old one.
  await db.insert(pushTokens).values({ userId, token }).onConflictDoUpdate({ target: pushTokens.token, set: { userId, createdAt: new Date() } });
}

export async function removePushToken(userId: string, token: string) {
  await db.delete(pushTokens).where(and(eq(pushTokens.token, token), eq(pushTokens.userId, userId)));
}
