import { Router } from 'express';
import { z } from 'zod';

import { createRateLimiter } from '../../utils/rate-limiter.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { changePasswordSchema, deleteAccountSchema, displayNameSchema } from '../auth/auth.schemas.js';
import { changePassword, deleteAccount, logoutEverywhere } from '../auth/auth.service.js';
import { exportAccount, updateProfile } from './account.service.js';

const updateProfileSchema = z.object({ displayName: displayNameSchema });

export const accountRouter = Router();

accountRouter.use(requireAuth);

// Shared by every route that checks the password, so guesses cannot be spread between them.
const passwordRateLimit = createRateLimiter(15, 10);

accountRouter.patch('/', async (request, response) => {
  const { displayName } = updateProfileSchema.parse(request.body);
  const data = await updateProfile(request.auth!.userId, displayName);
  response.status(200).json({ data });
});

accountRouter.get('/export', async (request, response) => {
  const data = await exportAccount(request.auth!.userId);
  response.status(200).json({ data });
});

accountRouter.post('/password', passwordRateLimit, async (request, response) => {
  const input = changePasswordSchema.parse(request.body);
  const data = await changePassword(request.auth!.userId, input);
  response.status(200).json({ data });
});

accountRouter.post('/logout-everywhere', async (request, response) => {
  await logoutEverywhere(request.auth!.userId);
  response.status(204).end();
});

// POST because the password travels in the body, which DELETE requests may drop.
accountRouter.post('/delete', passwordRateLimit, async (request, response) => {
  const { password } = deleteAccountSchema.parse(request.body);
  await deleteAccount(request.auth!.userId, password);
  response.status(204).end();
});
