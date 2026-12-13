import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { assetsRouter } from './modules/assets/assets.routes.js';
import { liabilitiesRouter } from './modules/liabilities/liabilities.routes.js';
import { milestonesRouter } from './modules/milestones/milestones.routes.js';
import { wealthRouter } from './modules/wealth/wealth.routes.js';
import { activitiesRouter } from './modules/activities/activities.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { HttpError } from './utils/http-error.js';

export const app = express();

const allowedOrigins = env.CORS_ORIGINS.split(',').map((origin) => origin.trim());

app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error('Origin is not allowed'));
    },
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  })
);

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/assets', assetsRouter);
app.use('/api/v1/liabilities', liabilitiesRouter);
app.use('/api/v1/milestones', milestonesRouter);
app.use('/api/v1/wealth', wealthRouter);
app.use('/api/v1/activities', activitiesRouter);
app.use('/api/v1/settings', settingsRouter);

app.get('/api/v1/health', (_request, response) => {
  response.status(200).json({ data: { status: 'ok' } });
});

app.use((_request, response) => {
  response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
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

  console.error('Unhandled API error');
  response.status(500).json({
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
  });
};

app.use(errorHandler);
