import { z } from 'zod';

import { dateSchema, positiveMoneySchema } from '../../utils/schemas.js';

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(120),
  targetAmount: positiveMoneySchema,
  targetDate: dateSchema.nullable().optional(),
});

export const updateMilestoneSchema = createMilestoneSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field must be provided' });

export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
