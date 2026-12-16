import rateLimit, { type Options } from 'express-rate-limit';

export function createRateLimiter(windowMinutes: number, limit: number, keyGenerator?: Options['keyGenerator']) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    ...(keyGenerator ? { keyGenerator } : {}),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } },
  });
}
