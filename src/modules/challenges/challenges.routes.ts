import { Router } from 'express';

import { createRateLimiter } from '../../utils/rate-limiter.js';
import { idSchema } from '../../utils/schemas.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { createChallengeSchema, inviteCodeSchema, joinChallengeSchema } from './challenges.schemas.js';
import { createChallenge, getChallenge, joinChallenge, leaveChallenge, listChallenges, previewChallenge } from './challenges.service.js';

export const challengesRouter = Router();

challengesRouter.use(requireAuth);

challengesRouter.get('/', async (request, response) => {
  const data = await listChallenges(request.auth!.userId);
  response.status(200).json({ data });
});

challengesRouter.post('/', async (request, response) => {
  const input = createChallengeSchema.parse(request.body);
  const data = await createChallenge(request.auth!.userId, input);
  response.status(201).json({ data });
});

// Shared by looking up and joining, and few enough tries that invite codes cannot be guessed.
const inviteCodeRateLimit = createRateLimiter(15, 30);

challengesRouter.get('/invites/:code', inviteCodeRateLimit, async (request, response) => {
  const code = inviteCodeSchema.parse(request.params.code);
  const data = await previewChallenge(request.auth!.userId, code);
  response.status(200).json({ data });
});

challengesRouter.post('/join', inviteCodeRateLimit, async (request, response) => {
  const { code } = joinChallengeSchema.parse(request.body);
  const data = await joinChallenge(request.auth!.userId, code);
  response.status(200).json({ data });
});

challengesRouter.get('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const data = await getChallenge(request.auth!.userId, id);
  response.status(200).json({ data });
});

challengesRouter.delete('/:id/participation', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  await leaveChallenge(request.auth!.userId, id);
  response.status(204).end();
});
