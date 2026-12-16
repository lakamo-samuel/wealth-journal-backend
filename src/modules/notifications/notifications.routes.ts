import { Router } from 'express';
import { z } from 'zod';

import { requireAuth } from '../auth/auth.middleware.js';
import { removePushToken, savePushToken } from './push.js';

const tokenSchema = z.object({ token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[^\]]{10,200}\]$/, 'Not an Expo push token') });

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.post('/push-token', async (request, response) => {
  const { token } = tokenSchema.parse(request.body);
  await savePushToken(request.auth!.userId, token);
  response.status(204).end();
});

notificationsRouter.post('/push-token/remove', async (request, response) => {
  const { token } = tokenSchema.parse(request.body);
  await removePushToken(request.auth!.userId, token);
  response.status(204).end();
});
