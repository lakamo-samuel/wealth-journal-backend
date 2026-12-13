import { Router } from 'express';
import { z } from 'zod';

import { requireAuth } from '../auth/auth.middleware.js';
import { getConversionFactorsTo, convertUsingRate } from '../../domain/financial/exchange-rates.js';
import { getAccountCurrency } from '../../utils/account.js';
import { archiveAsset, createAsset, getAsset, getAssetHistory, listAssets, updateAsset } from './assets.service.js';
import { createAssetSchema, updateAssetSchema } from './assets.schemas.js';

export const assetsRouter = Router();

assetsRouter.use(requireAuth);

assetsRouter.get('/', async (request, response) => {
  const query = z.object({ category: createAssetSchema.shape.category.optional(), search: z.string().trim().max(120).optional() }).parse(request.query);
  const result = await listAssets(request.auth!.userId, query);
  const displayCurrency = await getAccountCurrency(request.auth!.userId);
  const factors = await getConversionFactorsTo(displayCurrency, result.map((asset) => asset.currency));
  const displayed = result.map((asset) => ({
    ...asset,
    displayCurrentValue: convertUsingRate(asset.currentValue, factors[asset.currency]!.rate),
    displayCurrency,
  }));
  response.status(200).json({ data: displayed });
});

assetsRouter.post('/', async (request, response) => {
  const input = createAssetSchema.parse(request.body);
  const result = await createAsset(request.auth!.userId, input);
  response.status(201).json({ data: result });
});

assetsRouter.get('/:id/history', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await getAssetHistory(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

assetsRouter.get('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await getAsset(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

assetsRouter.patch('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const input = updateAssetSchema.parse(request.body);
  const result = await updateAsset(request.auth!.userId, id, input);
  response.status(200).json({ data: result });
});

assetsRouter.delete('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await archiveAsset(request.auth!.userId, id);
  response.status(200).json({ data: result });
});
