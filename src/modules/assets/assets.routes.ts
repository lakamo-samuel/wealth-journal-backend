import { Router } from 'express';

import { requireAuth } from '../auth/auth.middleware.js';
import { createCurrencyConverter } from '../../domain/financial/exchange-rates.js';
import { getAccountCurrency } from '../../utils/account.js';
import { idSchema } from '../../utils/schemas.js';
import { archiveAsset, createAsset, getAsset, getAssetHistory, listAssets, updateAsset } from './assets.service.js';
import { createAssetSchema, listAssetsSchema, updateAssetSchema } from './assets.schemas.js';

export const assetsRouter = Router();

assetsRouter.use(requireAuth);

assetsRouter.get('/', async (request, response) => {
  const userId = request.auth!.userId;
  const assets = await listAssets(userId, listAssetsSchema.parse(request.query));
  const displayCurrency = await getAccountCurrency(userId);
  const { convert } = await createCurrencyConverter(displayCurrency, assets.map((asset) => asset.currency));
  const displayed = assets.map((asset) => ({
    ...asset,
    displayCurrentValue: convert(asset.currentValue, asset.currency),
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
  const id = idSchema.parse(request.params.id);
  const result = await getAssetHistory(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

assetsRouter.get('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const result = await getAsset(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

assetsRouter.patch('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const input = updateAssetSchema.parse(request.body);
  const result = await updateAsset(request.auth!.userId, id, input);
  response.status(200).json({ data: result });
});

assetsRouter.delete('/:id', async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const result = await archiveAsset(request.auth!.userId, id);
  response.status(200).json({ data: result });
});
