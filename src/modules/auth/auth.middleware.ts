import type { RequestHandler } from 'express';

import { HttpError } from '../../utils/http-error.js';
import { verifyAccessToken } from './auth.service.js';

export const requireAuth: RequestHandler = (request, _response, next) => {
  const authorization = request.header('authorization');
  const [scheme, token] = authorization?.split(' ') ?? [];

  if (scheme !== 'Bearer' || !token) {
    next(new HttpError(401, 'AUTHENTICATION_REQUIRED', 'A valid bearer token is required'));
    return;
  }

  try {
    request.auth = verifyAccessToken(token);
    next();
  } catch (error) {
    next(error);
  }
};