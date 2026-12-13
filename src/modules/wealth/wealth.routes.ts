import { Router } from 'express';

import { requireAuth } from '../auth/auth.middleware.js';
import { getWealthHistory, getWealthSummary } from './wealth.service.js';

export const wealthRouter = Router();

wealthRouter.use(requireAuth);

wealthRouter.get('/summary', async (request, response) => {
  const result = await getWealthSummary(request.auth!.userId);
  response.status(200).json({ data: result });
});

wealthRouter.get('/history', async (request, response) => {
  const result = await getWealthHistory(request.auth!.userId);
  response.status(200).json({ data: result });
});
