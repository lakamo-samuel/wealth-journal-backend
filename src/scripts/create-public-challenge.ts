import { parseArgs } from 'node:util';

import { sql } from '../database/index.js';
import { challengeGoalSchema } from '../modules/challenges/challenges.schemas.js';
import { createPublicChallenge } from '../modules/challenges/challenges.service.js';

/**
 * Creates a featured challenge that anyone can join. For the app's owner only.
 * pnpm challenges:public --title "January Savings Sprint" --target 500000 --ends 2027-01-31 [--currency NGN] [--measure growth|reach]
 * 'growth' (the default) counts what people's net worth grows by after joining; 'reach' counts their whole net worth.
 */
const { values } = parseArgs({
  options: { title: { type: 'string' }, target: { type: 'string' }, ends: { type: 'string' }, currency: { type: 'string', default: 'NGN' }, measure: { type: 'string', default: 'growth' } },
});

try {
  const input = challengeGoalSchema.parse({ title: values.title, targetAmount: values.target, endsOn: values.ends, measure: values.measure });
  const currency = values.currency!.toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('The currency must be a three-letter code such as NGN');
  const challenge = await createPublicChallenge({ ...input, currency });
  console.log(`Created “${challenge.title}” (${challenge.id}). It is now listed under Featured challenges.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
