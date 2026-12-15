import { date, index, numeric, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const challenges = pgTable(
  'challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 80 }).notNull(),
    /** The net worth both people are racing to reach, agreed by joining. */
    targetAmount: numeric('target_amount', { precision: 20, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    /** The last day of the challenge, in UTC. */
    endsOn: date('ends_on').notNull(),
    inviteCode: varchar('invite_code', { length: 8 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('challenges_invite_code_unique').on(table.inviteCode)]
);

export const challengeParticipants = pgTable(
  'challenge_participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeId: uuid('challenge_id')
      .notNull()
      .references(() => challenges.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reachedAt: timestamp('reached_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('challenge_participants_challenge_user_unique').on(table.challengeId, table.userId),
    index('challenge_participants_user_idx').on(table.userId),
  ]
);
