import { z } from 'zod';

import { assetCategory } from '../../database/schema/financial.js';

const moneySchema = z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/, 'Enter a valid non-negative amount');
const dateSchema = z.iso.date();
const attributesSchema = z.record(z.string(), z.unknown()).default({});

export const createAssetSchema = z.object({
  category: z.enum(assetCategory.enumValues),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().positive().nullable().optional(),
  acquisitionCost: moneySchema,
  currentValue: moneySchema,
  acquiredAt: dateSchema.nullable().optional(),
  valuationDate: dateSchema,
  notes: z.string().trim().max(4000).nullable().optional(),
  attributes: attributesSchema,
});

export const updateAssetSchema = createAssetSchema.partial().refine(
  (value) =>
    Object.keys(value).length > 0 &&
    (value.valuationDate === undefined || value.currentValue !== undefined),
  { message: 'A valuation date must be supplied with a current value' }
);

export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>;