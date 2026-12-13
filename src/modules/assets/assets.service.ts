import { and, desc, eq, ilike, isNull } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { shouldApplyValuation } from '../../domain/financial/money.js';
import {
  assetValuations,
  assets,
  financialActivities,
} from '../../database/schema/financial.js';
import { HttpError } from '../../utils/http-error.js';
import { getAccountCurrency } from '../../utils/account.js';
import type { CreateAssetInput, UpdateAssetInput } from './assets.schemas.js';

type AssetFilters = { category?: CreateAssetInput['category']; search?: string };

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

async function findOwnedAsset(userId: string, assetId: string, lock = false) {
  const query = db
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), eq(assets.userId, userId), isNull(assets.archivedAt)))
    .limit(1);
  const [asset] = lock ? await query.for('update') : await query;

  if (!asset) throw new HttpError(404, 'ASSET_NOT_FOUND', 'Asset was not found');
  return asset;
}

export async function listAssets(userId: string, filters: AssetFilters) {
  const conditions = [eq(assets.userId, userId), isNull(assets.archivedAt)];
  if (filters.category) conditions.push(eq(assets.category, filters.category));
  if (filters.search) conditions.push(ilike(assets.name, `%${filters.search}%`));

  return db.select().from(assets).where(and(...conditions)).orderBy(desc(assets.updatedAt));
}

export async function createAsset(userId: string, input: CreateAssetInput) {
  return db.transaction(async (transaction) => {
    const currency = await getAccountCurrency(userId, transaction);
    const [asset] = await transaction
      .insert(assets)
      .values({
        userId,
        category: input.category,
        name: input.name,
        quantity: input.quantity ?? null,
        currency,
        acquisitionCost: input.acquisitionCost,
        currentValue: input.currentValue,
        acquiredAt: input.acquiredAt ?? null,
        valuationDate: input.valuationDate,
        notes: input.notes ?? null,
        attributes: input.attributes,
      })
      .returning();

    await transaction.insert(assetValuations).values({
      userId,
      assetId: asset.id,
      value: asset.currentValue,
      currency,
      valuationDate: asset.valuationDate,
    });
    await transaction.insert(financialActivities).values({
      userId,
      type: 'asset_created',
      description: `Added asset: ${asset.name}`,
      amount: asset.currentValue,
      currency,
      assetId: asset.id,
      occurredAt: new Date(`${asset.valuationDate}T12:00:00.000Z`),
      details: { category: asset.category },
    });

    return asset;
  });
}

export async function getAsset(userId: string, assetId: string) {
  return findOwnedAsset(userId, assetId);
}

export async function getAssetHistory(userId: string, assetId: string) {
  await findOwnedAsset(userId, assetId);
  return db
    .select()
    .from(assetValuations)
    .where(and(eq(assetValuations.userId, userId), eq(assetValuations.assetId, assetId)))
    .orderBy(assetValuations.valuationDate, assetValuations.createdAt);
}

export async function updateAsset(userId: string, assetId: string, input: UpdateAssetInput) {
  return db.transaction(async (transaction) => {
    const [asset] = await transaction
      .select()
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.userId, userId), isNull(assets.archivedAt)))
      .for('update')
      .limit(1);

    if (!asset) throw new HttpError(404, 'ASSET_NOT_FOUND', 'Asset was not found');

    const { currentValue, valuationDate, ...details } = input;
    const currentValuationDate = currentValue === undefined ? undefined : valuationDate ?? todayUtc();
    const updatesCurrentValue =
      currentValue !== undefined &&
      currentValuationDate !== undefined &&
      shouldApplyValuation(asset.valuationDate, currentValuationDate);
    const [updated] = await transaction
      .update(assets)
      .set({
        ...details,
        ...(updatesCurrentValue && currentValue !== undefined ? { currentValue } : {}),
        ...(updatesCurrentValue && currentValuationDate ? { valuationDate: currentValuationDate } : {}),
        updatedAt: new Date(),
      })
      .where(eq(assets.id, asset.id))
      .returning();

    if (currentValue !== undefined) {
      if (!currentValuationDate) throw new Error('A valuation date is required');
      await transaction.insert(assetValuations).values({
        userId,
        assetId,
        value: currentValue,
        currency: asset.currency,
        valuationDate: currentValuationDate,
      });
      await transaction.insert(financialActivities).values({
        userId,
        type: 'asset_valuation_updated',
        description: `Updated valuation: ${asset.name}`,
        amount: currentValue,
        currency: asset.currency,
        assetId,
        occurredAt: new Date(`${currentValuationDate}T12:00:00.000Z`),
        details: { previousValue: asset.currentValue, updatesCurrentValue },
      });
    }

    return updated;
  });
}

export async function archiveAsset(userId: string, assetId: string) {
  return db.transaction(async (transaction) => {
    const [asset] = await transaction
      .select()
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.userId, userId), isNull(assets.archivedAt)))
      .for('update')
      .limit(1);

    if (!asset) throw new HttpError(404, 'ASSET_NOT_FOUND', 'Asset was not found');

    const archivedAt = new Date();
    const [updated] = await transaction
      .update(assets)
      .set({ archivedAt, updatedAt: archivedAt })
      .where(eq(assets.id, asset.id))
      .returning();
    await transaction.insert(financialActivities).values({
      userId,
      type: 'asset_archived',
      description: `Archived asset: ${asset.name}`,
      amount: asset.currentValue,
      currency: asset.currency,
      assetId: asset.id,
      occurredAt: archivedAt,
    });

    return updated;
  });
}