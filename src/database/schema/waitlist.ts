import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/** People who asked to hear when the app is available, from the website. Not linked to accounts. */
export const waitlistSignups = pgTable('waitlist_signups', {
  id: uuid('id').defaultRandom().primaryKey(),
  /** Stored lowercased, so the same address is only listed once. */
  email: varchar('email', { length: 320 }).notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
