import { Router } from 'express';

import { requireAuth } from '../auth/auth.middleware.js';
import { accountCurrencySchema } from './settings.schemas.js';
import { getAccountSettings, updateAccountCurrency } from './settings.service.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/', async (request, response) => {
  const result = await getAccountSettings(request.auth!.userId);
  response.status(200).json({ data: result });
});

settingsRouter.patch('/', async (request, response) => {
  const input = accountCurrencySchema.parse(request.body);
  const result = await updateAccountCurrency(request.auth!.userId, input);
  response.status(200).json({ data: result });
});
