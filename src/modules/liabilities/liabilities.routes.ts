import { Router } from 'express';
import { z } from 'zod';

import { requireAuth } from '../auth/auth.middleware.js';
import { getConversionFactorsTo, convertUsingRate } from '../../domain/financial/exchange-rates.js';
import { getAccountCurrency } from '../../utils/account.js';
import { archiveLiability, createLiability, getLiability, getLiabilityHistory, listLiabilities, recordPayment, updateLiability } from './liabilities.service.js';
import { createLiabilitySchema, paymentSchema, updateLiabilitySchema } from './liabilities.schemas.js';

export const liabilitiesRouter = Router();

liabilitiesRouter.use(requireAuth);

liabilitiesRouter.get('/', async (request, response) => {
  const result = await listLiabilities(request.auth!.userId);
  const displayCurrency = await getAccountCurrency(request.auth!.userId);
  const factors = await getConversionFactorsTo(displayCurrency, result.map((liability) => liability.currency));
  const displayed = result.map((liability) => ({
    ...liability,
    displayOriginalAmount: convertUsingRate(liability.originalAmount, factors[liability.currency]!.rate),
    displayOutstandingBalance: convertUsingRate(liability.outstandingBalance, factors[liability.currency]!.rate),
    displayCurrency,
  }));
  response.status(200).json({ data: displayed });
});

liabilitiesRouter.post('/', async (request, response) => {
  const input = createLiabilitySchema.parse(request.body);
  const result = await createLiability(request.auth!.userId, input);
  response.status(201).json({ data: result });
});

liabilitiesRouter.patch('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const input = updateLiabilitySchema.parse(request.body);
  const result = await updateLiability(request.auth!.userId, id, input);
  response.status(200).json({ data: result });
});

liabilitiesRouter.delete('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await archiveLiability(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

liabilitiesRouter.get('/:id/history', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await getLiabilityHistory(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

liabilitiesRouter.get('/:id', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const result = await getLiability(request.auth!.userId, id);
  response.status(200).json({ data: result });
});

liabilitiesRouter.post('/:id/payments', async (request, response) => {
  const id = z.uuid().parse(request.params.id);
  const input = paymentSchema.parse(request.body);
  const result = await recordPayment(request.auth!.userId, id, input);
  response.status(201).json({ data: result });
});
