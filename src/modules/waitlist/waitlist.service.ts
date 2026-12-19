import { asc, eq } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { waitlistSignups } from '../../database/schema/waitlist.js';

/** Adds an address to the waitlist. Joining twice changes nothing. */
export async function joinWaitlist(email: string) {
  await db.insert(waitlistSignups).values({ email }).onConflictDoNothing({ target: waitlistSignups.email });
}

export async function listWaitlist() {
  return db.select({ email: waitlistSignups.email, joinedAt: waitlistSignups.createdAt }).from(waitlistSignups).orderBy(asc(waitlistSignups.createdAt));
}

/** Takes an address off the waitlist. Returns whether it was on it. */
export async function leaveWaitlist(email: string) {
  const removed = await db.delete(waitlistSignups).where(eq(waitlistSignups.email, email.trim().toLowerCase())).returning({ id: waitlistSignups.id });
  return removed.length > 0;
}
