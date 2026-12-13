import { z } from 'zod';

import { latestCalendarDate } from './date.js';

// Matches NUMERIC(20, 2): up to 18 whole digits and 2 decimals.
export const moneySchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/, 'Enter a valid non-negative amount');
export const positiveMoneySchema = moneySchema.refine((value) => /[1-9]/.test(value), 'Amount must be greater than zero');
export const dateSchema = z.iso.date();
/** For events that have already happened, such as payments and valuations. */
export const pastDateSchema = dateSchema.refine((value) => value <= latestCalendarDate(), 'Date cannot be in the future');
export const idSchema = z.uuid();
