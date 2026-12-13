import { z } from 'zod';

import { assetCategory } from '../../database/schema/financial.js';
import { dateSchema, moneySchema, pastDateSchema } from '../../utils/schemas.js';

const maxPostgresInteger = 2_147_483_647;

const assetFieldsSchema = z.object({
  category: z.enum(assetCategory.enumValues),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().positive().max(maxPostgresInteger).nullable().optional(),
  acquisitionCost: moneySchema,
  currentValue: moneySchema,
  acquiredAt: dateSchema.nullable().optional(),
  valuationDate: pastDateSchema,
  notes: z.string().trim().max(4000).nullable().optional(),
  attributes: z.record(z.string(), z.unknown()),
});

export const listAssetsSchema = z.object({
  category: assetFieldsSchema.shape.category.optional(),
  search: z.string().trim().max(120).optional(),
});

export const createAssetSchema = assetFieldsSchema.extend({
  attributes: assetFieldsSchema.shape.attributes.default({}),
});

// Built from the fields without defaults: a default here would overwrite stored attributes on every partial update.
export const updateAssetSchema = assetFieldsSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field must be provided' })
  .refine((value) => value.valuationDate === undefined || value.currentValue !== undefined, {
    message: 'A valuation date must be supplied with a current value',
  });

export type AssetFilters = z.infer<typeof listAssetsSchema>;
export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>;
