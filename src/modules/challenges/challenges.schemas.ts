import { z } from 'zod';

import { todayUtc } from '../../utils/date.js';
import { dateSchema, positiveMoneySchema } from '../../utils/schemas.js';

const maxDurationDays = 5 * 366;
const teamSchema = z.union([z.literal(1), z.literal(2)]);

export const challengeGoalSchema = z.object({
  title: z.string().trim().min(1).max(80),
  measure: z.enum(['growth', 'reach']).default('growth'),
  targetAmount: positiveMoneySchema,
  endsOn: dateSchema
    .refine((value) => value > todayUtc(), 'The end date must be after today')
    .refine((value) => Date.parse(value) - Date.parse(todayUtc()) <= maxDurationDays * 86_400_000, 'A challenge can last at most 5 years'),
});

export const createChallengeSchema = z.discriminatedUnion('mode', [
  // 2 for a challenge with one friend, 10 for a group.
  challengeGoalSchema.extend({ mode: z.literal('race'), capacity: z.union([z.literal(2), z.literal(10)]).default(10) }),
  challengeGoalSchema.extend({ mode: z.literal('teams') }),
]);

export const inviteCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/, 'Enter the 8-character code');

export const joinChallengeSchema = z.object({ code: inviteCodeSchema, team: teamSchema.optional() });

export type ChallengeGoalInput = z.infer<typeof challengeGoalSchema>;
export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;
