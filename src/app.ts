import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { sql } from './database/index.js';
import { accountRouter } from './modules/account/account.routes.js';
import { challengesRouter, invitesRouter } from './modules/challenges/challenges.routes.js';
import { waitlistRouter } from './modules/waitlist/waitlist.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { assetsRouter } from './modules/assets/assets.routes.js';
import { liabilitiesRouter } from './modules/liabilities/liabilities.routes.js';
import { milestonesRouter } from './modules/milestones/milestones.routes.js';
import { wealthRouter } from './modules/wealth/wealth.routes.js';
import { activitiesRouter } from './modules/activities/activities.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { reportError } from './instrument.js';
import { HttpError } from './utils/http-error.js';
import { createRateLimiter } from './utils/rate-limiter.js';

export const app = express();

const allowedOrigins = env.CORS_ORIGINS.split(',').map((origin) => origin.trim());

app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.use(helmet());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '1mb' }));
// Saving one record refreshes several queries, so ordinary use needs far more than one request per action.
app.use(createRateLimiter(15, 1000));

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/account', accountRouter);
app.use('/api/v1/assets', assetsRouter);
app.use('/api/v1/liabilities', liabilitiesRouter);
app.use('/api/v1/milestones', milestonesRouter);
app.use('/api/v1/challenges', challengesRouter);
app.use('/api/v1/invites', invitesRouter);
app.use('/api/v1/waitlist', waitlistRouter);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/wealth', wealthRouter);
app.use('/api/v1/activities', activitiesRouter);
app.use('/api/v1/settings', settingsRouter);

// For the host's health checks: healthy only while the database answers.
app.get('/api/v1/health', async (_request, response) => {
  try {
    await sql`select 1`;
    response.status(200).json({ data: { status: 'ok' } });
  } catch {
    response.status(503).json({ error: { code: 'UNAVAILABLE', message: 'The database is not reachable' } });
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

// Body-parser errors (malformed JSON, oversized bodies) carry the 4xx status they should be answered with.
function isInvalidRequestError(error: unknown): error is Error & { status: number } {
  return error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 500;
}

const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request data is invalid',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.statusCode).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (isInvalidRequestError(error)) {
    response.status(error.status).json({
      error: { code: 'INVALID_REQUEST', message: 'The request could not be read' },
    });
    return;
  }

  // Drizzle puts query parameters in its own message, so log only the underlying database error.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  console.error(`Unhandled API error: ${request.method} ${request.path}`, cause instanceof Error ? cause.stack : cause);
  reportError(cause);
  response.status(500).json({
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
  });
};

app.use(errorHandler);
