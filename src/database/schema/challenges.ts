import { boolean, date, index, numeric, pgTable, smallint, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const challenges = pgTable(
  'challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 80 }).notNull(),
    /**
     * 'race': everyone for themselves. 'teams': two teams, and a team wins once all its members reach the goal.
     * Teams are named after their first member, so nobody has to name a team for people who haven't joined.
     */
    mode: varchar('mode', { length: 10 }).$type<'race' | 'teams'>().notNull().default('race'),
    /**
     * 'growth': only what someone's net worth grows by after they join counts, so everyone starts at zero.
     * 'reach': their whole net worth counts, and the goal is a total to reach.
     */
    measure: varchar('measure', { length: 10 }).$type<'growth' | 'reach'>().notNull().default('growth'),
    /** How many people a race takes: 2 for a challenge with one friend, 10 for a group. */
    capacity: smallint('capacity').notNull().default(10),
    /** Featured challenges anyone can join. Only the app's owner creates them, with a server command. */
    isPublic: boolean('is_public').notNull().default(false),
    /** The net worth everyone is racing to reach, agreed by joining. */
    targetAmount: numeric('target_amount', { precision: 20, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    /** The last day of the challenge, in UTC. */
    endsOn: date('ends_on').notNull(),
    inviteCode: varchar('invite_code', { length: 8 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('challenges_invite_code_unique').on(table.inviteCode), index('challenges_public_idx').on(table.isPublic, table.endsOn)]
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
    /** 'invited' people were asked to a rematch and have not accepted yet. */
    status: varchar('status', { length: 10 }).$type<'joined' | 'invited'>().notNull().default('joined'),
    /** 1 or 2 in a team challenge. */
    team: smallint('team'),
    /** Net worth when they joined, in the challenge's currency. Only set when the challenge counts growth. */
    startNetWorth: numeric('start_net_worth', { precision: 20, scale: 2 }),
    reachedAt: timestamp('reached_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('challenge_participants_challenge_user_unique').on(table.challengeId, table.userId),
    index('challenge_participants_user_idx').on(table.userId),
  ]
);

/** Expo push tokens, one per signed-in device. */
export const pushTokens = pgTable(
  'push_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('push_tokens_token_unique').on(table.token), index('push_tokens_user_idx').on(table.userId)]
);
