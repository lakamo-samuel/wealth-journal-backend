import { fileURLToPath } from 'node:url';

import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { db, sql } from './index.js';

/**
 * Brings the database up to date. Runs before the server starts on every deploy, so a release never runs
 * against tables it doesn't expect. Each migration is applied once, in order, inside a transaction.
 */
const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

try {
  await migrate(db, { migrationsFolder });
  console.info('Database is up to date');
} catch (error) {
  console.error('Database migration failed', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
