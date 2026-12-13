import { app } from './app.js';
import { env } from './config/env.js';
import { sql } from './database/index.js';

async function startServer() {
  try {
    await sql`select 1`;
  } catch {
    console.error('Unable to connect to PostgreSQL. Check DATABASE_URL and database availability.');
    await sql.end();
    process.exitCode = 1;
    return;
  }

  const server = app.listen(env.PORT, () => {
    console.info(`WealthRise API listening on port ${env.PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      void sql.end().then(() => {
        process.exitCode = 0;
      });
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void startServer();