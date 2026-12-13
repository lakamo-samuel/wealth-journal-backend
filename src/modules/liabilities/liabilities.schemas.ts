import { z } from 'zod';

const positiveMoneySchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/, 'Enter a valid amount')
  .refine((value) => /[1-9]/.test(value), 'Amount must be greater than zero');
const dateSchema = z.iso.date();

export const createLiabilitySchema = z.object({
  name: z.string().trim().min(1).max(120),
  originalAmount: positiveMoneySchema,
  interestRate: z.string().regex(/^\d{1,3}(\.\d{1,5})?$/).nullable().optional(),
  startedAt: dateSchema.nullable().optional(),
  dueAt: dateSchema.nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const paymentSchema = z.object({
  amount: positiveMoneySchema,
  paidAt: dateSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const updateLiabilitySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  outstandingBalance: positiveMoneySchema.optional(),
  interestRate: z.string().regex(/^\d{1,3}(\.\d{1,5})?$/).nullable().optional(),
  startedAt: dateSchema.nullable().optional(),
  dueAt: dateSchema.nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one field must be provided' });

export type CreateLiabilityInput = z.infer<typeof createLiabilitySchema>;
export type UpdateLiabilityInput = z.infer<typeof updateLiabilitySchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
