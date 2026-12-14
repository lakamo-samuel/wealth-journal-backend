import { Router } from 'express';

import { idSchema } from '../../utils/schemas.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { createMilestone, deleteMilestone, listMilestones, markMilestoneCelebrated, updateMilestone } from './milestones.service.js';
import { createMilestoneSchema, updateMilestoneSchema } from './milestones.schemas.js';

export const milestonesRouter = Router();

milestonesRouter.use(requireAuth);

milestonesRouter.get('/', async (request, response) => {
  const data = await listMilestones(request.auth!.userId);
  response.status(200).json({ data });
});

milestonesRouter.post('/', async (request, response) => {
  const input = createMilestoneSchema.parse(request.body);
  const data = await createMilestone(request.auth!.userId, input);
  response.status(201).json({ data });
});

milestonesRouter.patch('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const input = updateMilestoneSchema.parse(request.body);
  const data = await updateMilestone(request.auth!.userId, id, input);
  response.status(200).json({ data });
});

milestonesRouter.post('/:id/celebrated', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  await markMilestoneCelebrated(request.auth!.userId, id);
  response.status(204).end();
});

milestonesRouter.delete('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  await deleteMilestone(request.auth!.userId, id);
  response.status(204).end();
});
