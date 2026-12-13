import { and, desc, eq } from 'drizzle-orm';
import { Decimal } from 'decimal.js';
import { Router } from 'express';
import { z } from 'zod';

import { db } from '../../database/index.js';
import { financialActivities, financialActivityType } from '../../database/schema/financial.js';
import { getConversionFactorsTo } from '../../domain/financial/exchange-rates.js';
import { getAccountCurrency } from '../../utils/account.js';
import { requireAuth } from '../auth/auth.middleware.js';

const querySchema = z.object({
  type: z.enum(financialActivityType.enumValues).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const activitiesRouter = Router();

activitiesRouter.use(requireAuth);

activitiesRouter.get('/', async (request, response) => {
  const query = querySchema.parse(request.query);
  const conditions = [eq(financialActivities.userId, request.auth!.userId)];
  if (query.type) conditions.push(eq(financialActivities.type, query.type));

  const result = await db
    .select()
    .from(financialActivities)
    .where(and(...conditions))
    .orderBy(desc(financialActivities.occurredAt), desc(financialActivities.createdAt))
    .limit(query.limit);

  const baseCurrency = await getAccountCurrency(request.auth!.userId);
  const factors = await getConversionFactorsTo(
    baseCurrency,
    result.flatMap((activity) => activity.currency ? [activity.currency] : [])
  );
  const convertedActivities = result.map((activity) => ({
    ...activity,
    displayAmount: activity.amount === null
      ? null
      : new Decimal(activity.amount)
        .times(factors[activity.currency ?? baseCurrency]?.rate ?? 1)
        .toDecimalPlaces(2)
        .toFixed(2),
    displayCurrency: baseCurrency,
  }));

  response.status(200).json({ data: convertedActivities });
});
