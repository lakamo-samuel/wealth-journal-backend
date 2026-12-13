import { z } from 'zod';

export const accountCurrencySchema = z.object({
  currency: z.enum(['NGN', 'USD', 'GBP', 'EUR', 'CAD', 'AUD']),
});

export type AccountCurrencyInput = z.infer<typeof accountCurrencySchema>;
