import { z } from 'zod';

export const joinWaitlistSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  // A field people never see. Forms that fill it in are bots, and are thanked without being listed.
  company: z.string().max(200).optional(),
});
