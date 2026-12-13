import { z } from 'zod';

const positiveMoneySchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/, 'Enter a valid amount')
  .refine((value) => /[1-9]/.test(value), 'Target must be greater than zero');

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(120),
  targetAmount: positiveMoneySchema,
  targetDate: z.iso.date().nullable().optional(),
});

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  targetAmount: positiveMoneySchema.optional(),
  targetDate: z.iso.date().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one field must be provided' });

export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
