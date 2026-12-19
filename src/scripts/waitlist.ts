import { parseArgs } from 'node:util';

import { sql } from '../database/index.js';
import { leaveWaitlist, listWaitlist } from '../modules/waitlist/waitlist.service.js';

/**
 * The website's waitlist, for the app's owner only.
 * pnpm waitlist:export > waitlist.csv        Everyone on the list, oldest first, as CSV.
 * pnpm waitlist:remove --email a@example.com  Takes someone off the list when they ask.
 */
const { values, positionals } = parseArgs({ allowPositionals: true, options: { email: { type: 'string' } } });

try {
  const [command] = positionals;
  if (command === 'export') {
    const rows = await listWaitlist();
    console.log('email,joined_at');
    for (const { email, joinedAt } of rows) console.log(`${email},${joinedAt.toISOString()}`);
    console.error(`${rows.length} ${rows.length === 1 ? 'person' : 'people'} on the waitlist.`);
  } else if (command === 'remove') {
    if (!values.email) throw new Error('Give the address to remove: --email a@example.com');
    console.log((await leaveWaitlist(values.email)) ? `Removed ${values.email} from the waitlist.` : `${values.email} was not on the waitlist.`);
  } else {
    throw new Error('Use "export" or "remove --email ADDRESS"');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
