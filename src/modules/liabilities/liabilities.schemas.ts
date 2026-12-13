import { z } from 'zod';

import { dateSchema, moneySchema, pastDateSchema, positiveMoneySchema } from '../../utils/schemas.js';

const liabilityFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  interestRate: z.string().regex(/^\d{1,3}(\.\d{1,5})?$/).nullable().optional(),
  startedAt: dateSchema.nullable().optional(),
  dueAt: dateSchema.nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const createLiabilitySchema = liabilityFieldsSchema.extend({ originalAmount: positiveMoneySchema });

export const paymentSchema = z.object({
  amount: positiveMoneySchema,
  paidAt: pastDateSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
});

// Zero is valid here so a fully repaid liability can still be edited.
export const updateLiabilitySchema = liabilityFieldsSchema
  .extend({ outstandingBalance: moneySchema })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field must be provided' });

export type CreateLiabilityInput = z.infer<typeof createLiabilitySchema>;
export type UpdateLiabilityInput = z.infer<typeof updateLiabilitySchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
