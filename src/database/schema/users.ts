import { integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

export const appearanceMode = pgEnum('appearance_mode', ['light', 'dark', 'system']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: varchar('email', { length: 320 }).notNull(),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    /** A small square JPEG as a data URI, or the name of one of the app's avatars. */
    avatar: text('avatar'),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    /** Wrong passwords in a row; reset by signing in or resetting the password. */
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    /** Sign-in is refused until then, after too many wrong passwords in a row. */
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_unique').on(table.email)]
);

export const userSettings = pgTable(
  'user_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    currency: varchar('currency', { length: 3 }).notNull().default('NGN'),
    appearance: appearanceMode('appearance').notNull().default('light'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Africa/Lagos'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_settings_user_id_unique').on(table.userId)]
);