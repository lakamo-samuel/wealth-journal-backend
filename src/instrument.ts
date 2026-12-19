import * as Sentry from '@sentry/node';

import { env } from './config/env.js';

/**
 * Error reports for unexpected server failures, sent to Sentry only when SENTRY_DSN is set. Imported before
 * anything else so it can see every module. Reports carry no request bodies, cookies, headers or IP
 * addresses, which could hold passwords, tokens or figures.
 */
Sentry.init({
  dsn: env.SENTRY_DSN,
  enabled: Boolean(env.SENTRY_DSN),
  environment: env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate: 0,
  beforeSend(event) {
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
      delete event.request.headers;
      delete event.request.query_string;
    }
    delete event.user;
    return event;
  },
});

export const reportError = (error: unknown) => Sentry.captureException(error);
