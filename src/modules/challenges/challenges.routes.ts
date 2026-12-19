import { Router } from 'express';

import { createRateLimiter } from '../../utils/rate-limiter.js';
import { idSchema } from '../../utils/schemas.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { challengeGoalSchema, createChallengeSchema, inviteCodeSchema, joinChallengeSchema } from './challenges.schemas.js';
import {
  acceptInvitation,
  createChallenge,
  getAchievements,
  getChallenge,
  joinChallenge,
  joinPublicChallenge,
  leaveChallenge,
  listChallenges,
  listFeaturedChallenges,
  previewChallenge,
  publicInvite,
  startRematch,
} from './challenges.service.js';

export const challengesRouter = Router();

challengesRouter.use(requireAuth);

challengesRouter.get('/', async (request, response) => {
  response.status(200).json({ data: await listChallenges(request.auth!.userId) });
});

challengesRouter.post('/', async (request, response) => {
  const input = createChallengeSchema.parse(request.body);
  response.status(201).json({ data: await createChallenge(request.auth!.userId, input) });
});

challengesRouter.get('/featured', async (request, response) => {
  response.status(200).json({ data: await listFeaturedChallenges(request.auth!.userId) });
});

challengesRouter.get('/achievements', async (request, response) => {
  response.status(200).json({ data: await getAchievements(request.auth!.userId) });
});

// Shared by looking up and joining, and few enough tries per account that invite codes cannot be guessed.
const inviteCodeRateLimit = createRateLimiter(15, 30, (request) => request.auth!.userId);

challengesRouter.get('/invites/:code', inviteCodeRateLimit, async (request, response) => {
  const code = inviteCodeSchema.parse(request.params.code);
  response.status(200).json({ data: await previewChallenge(request.auth!.userId, code) });
});

challengesRouter.post('/join', inviteCodeRateLimit, async (request, response) => {
  const { code, team } = joinChallengeSchema.parse(request.body);
  response.status(200).json({ data: await joinChallenge(request.auth!.userId, code, team) });
});

challengesRouter.get('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  response.status(200).json({ data: await getChallenge(request.auth!.userId, id) });
});

challengesRouter.post('/:id/join', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  response.status(200).json({ data: await joinPublicChallenge(request.auth!.userId, id) });
});

challengesRouter.post('/:id/accept', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  response.status(200).json({ data: await acceptInvitation(request.auth!.userId, id) });
});

challengesRouter.post('/:id/rematch', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const input = challengeGoalSchema.parse(request.body);
  response.status(201).json({ data: await startRematch(request.auth!.userId, id, input) });
});

challengesRouter.delete('/:id/participation', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  await leaveChallenge(request.auth!.userId, id);
  response.status(204).end();
});

/**
 * For the website's invite page, which anyone with the link can open without an account. It shows only what the
 * person sharing the link chose to share: the challenge's name, goal and end date. Nobody is named.
 */
export const invitesRouter = Router();

invitesRouter.get('/:code', createRateLimiter(15, 60), async (request, response) => {
  const code = inviteCodeSchema.parse(request.params.code);
  response.status(200).json({ data: await publicInvite(code) });
});
