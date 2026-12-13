import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

async function waitUntilReady(url: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const sql = postgres(url, { max: 1, connect_timeout: 2 });
    try {
      await sql`select 1`;
      return;
    } catch {
      await wait(200);
    } finally {
      await sql.end();
    }
  }
  throw new Error('The test database did not start');
}

/** Runs the API tests against a throwaway, in-memory PostgreSQL container, never the database in .env. */
export default async function setup() {
  const container = docker(
    'run', '--detach', '--rm', '--tmpfs', '/var/lib/postgresql/data',
    '--env', 'POSTGRES_PASSWORD=test', '--publish', '127.0.0.1::5432', 'postgres:17-alpine'
  );
  const stop = () => void docker('stop', container);

  try {
    const address = docker('port', container, '5432/tcp');
    const url = `postgres://postgres:test@${address}/postgres`;
    await waitUntilReady(url);

    const sql = postgres(url, { max: 1, onnotice: () => undefined });
    await migrate(drizzle(sql), { migrationsFolder: 'drizzle' });
    await sql.end();

    // Test workers inherit these, and dotenv does not override variables that are already set.
    Object.assign(process.env, {
      NODE_ENV: 'test',
      DATABASE_URL: url,
      ACCESS_TOKEN_SECRET: 'test-access-token-secret-with-32-characters',
      REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-with-32-characters',
      PASSWORD_RESET_SECRET: 'test-password-reset-secret-with-32-characters',
      RESEND_API_KEY: '',
      EMAIL_FROM: '',
    });
  } catch (error) {
    stop();
    throw error;
  }

  return stop;
}
