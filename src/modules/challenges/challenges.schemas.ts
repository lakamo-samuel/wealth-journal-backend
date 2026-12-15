import { z } from 'zod';

import { dateSchema, positiveMoneySchema } from '../../utils/schemas.js';
import { todayUtc } from '../../utils/date.js';

const maxDurationDays = 5 * 366;

export const createChallengeSchema = z.object({
  title: z.string().trim().min(1).max(80),
  targetAmount: positiveMoneySchema,
  endsOn: dateSchema
    .refine((value) => value > todayUtc(), 'The end date must be after today')
    .refine((value) => Date.parse(value) - Date.parse(todayUtc()) <= maxDurationDays * 86_400_000, 'A challenge can last at most 5 years'),
});

export const inviteCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/, 'Enter the 8-character code');

export const joinChallengeSchema = z.object({ code: inviteCodeSchema });

export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;
export type JoinChallengeInput = z.infer<typeof joinChallengeSchema>;
