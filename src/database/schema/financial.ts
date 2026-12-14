import {
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const assetCategory = pgEnum('asset_category', [
  'cash_savings',
  'livestock',
  'real_estate',
  'investment',
  'vehicle',
  'electronics_equipment',
  'business',
  'other',
]);

export const financialActivityType = pgEnum('financial_activity_type', [
  'asset_created',
  'asset_valuation_updated',
  'asset_archived',
  'liability_created',
  'liability_payment',
  'liability_updated',
  'liability_archived',
]);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: assetCategory('category').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    quantity: integer('quantity'),
    currency: varchar('currency', { length: 3 }).notNull().default('NGN'),
    acquisitionCost: numeric('acquisition_cost', { precision: 20, scale: 2 }).notNull(),
    currentValue: numeric('current_value', { precision: 20, scale: 2 }).notNull(),
    acquiredAt: date('acquired_at'),
    valuationDate: date('valuation_date').notNull(),
    notes: text('notes'),
    attributes: jsonb('attributes').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    index('assets_user_created_idx').on(table.userId, table.createdAt),
    index('assets_user_category_idx').on(table.userId, table.category),
  ]
);

export const assetValuations = pgTable(
  'asset_valuations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'restrict' }),
    value: numeric('value', { precision: 20, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    valuationDate: date('valuation_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('asset_valuations_asset_date_idx').on(table.assetId, table.valuationDate),
    index('asset_valuations_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const liabilities = pgTable(
  'liabilities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull().default('NGN'),
    originalAmount: numeric('original_amount', { precision: 20, scale: 2 }).notNull(),
    outstandingBalance: numeric('outstanding_balance', { precision: 20, scale: 2 }).notNull(),
    interestRate: numeric('interest_rate', { precision: 8, scale: 5 }),
    startedAt: date('started_at'),
    dueAt: date('due_at'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [index('liabilities_user_created_idx').on(table.userId, table.createdAt)]
);

export const liabilityPayments = pgTable(
  'liability_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    liabilityId: uuid('liability_id')
      .notNull()
      .references(() => liabilities.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 20, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    paidAt: date('paid_at').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('liability_payments_liability_date_idx').on(table.liabilityId, table.paidAt),
    index('liability_payments_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const financialActivities = pgTable(
  'financial_activities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: financialActivityType('type').notNull(),
    description: varchar('description', { length: 240 }).notNull(),
    amount: numeric('amount', { precision: 20, scale: 2 }),
    currency: varchar('currency', { length: 3 }),
    assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'set null' }),
    liabilityId: uuid('liability_id').references(() => liabilities.id, { onDelete: 'set null' }),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('financial_activities_user_occurred_idx').on(table.userId, table.occurredAt)]
);

export const wealthMilestones = pgTable(
  'wealth_milestones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    targetAmount: numeric('target_amount', { precision: 20, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull().default('NGN'),
    targetDate: date('target_date'),
    achievedAt: timestamp('achieved_at', { withTimezone: true }),
    rewardGrantedAt: timestamp('reward_granted_at', { withTimezone: true }),
    celebratedAt: timestamp('celebrated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('wealth_milestones_user_created_idx').on(table.userId, table.createdAt)]
);
