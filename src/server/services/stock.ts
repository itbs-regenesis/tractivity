import { and, asc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { SessionUser } from '../auth/sessions';
import type { Db } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { outlets, products, stockBalances, stockOpeningCounts } from '../db/schema';
import { recordMovements } from '../ledger/ledger-service';
import { getActiveOutlet } from './outlet-session';
import { likePattern } from './search';
import { getIntSetting } from './settings';
import type { StockItem, StockList } from './stock-types';

/**
 * Which outlet a stock request is about. A BA always means the outlet they work at today and may
 * not name another; a supervisor must name one.
 */
export async function resolveOutletFor(
  db: Db,
  user: SessionUser,
  requestedOutletId: string | undefined,
  now: Date,
) {
  if (user.role === 'sales') {
    const active = await getActiveOutlet(db, user.id, now);
    if (!active || (requestedOutletId && requestedOutletId !== active.outlet.id)) {
      throw new AppError('OUTLET_NOT_ACTIVE');
    }
    return active.outlet;
  }
  if (!requestedOutletId) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'outletId', message: 'required' }],
    });
  }
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, requestedOutletId));
  if (!outlet) throw new AppError('NOT_FOUND');
  return outlet;
}

export async function listStock(
  db: Db,
  outletId: string,
  options: { q?: string | undefined; filter: 'all' | 'low' | 'out' },
): Promise<StockList> {
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, outletId));
  if (!outlet) throw new AppError('NOT_FOUND');
  const threshold = await getIntSetting(db, 'low_stock_threshold', 2);
  const defaultOpeningQty = await getIntSetting(db, 'default_opening_qty', 6);

  const conditions: SQL[] = [eq(products.isActive, true)];
  if (options.q) {
    const like = likePattern(options.q);
    const match = or(
      ilike(products.name, like),
      ilike(products.skuCode, like),
      ilike(products.barcode, like),
    );
    if (match) conditions.push(match);
  }
  const onHand = sql<number>`coalesce(${stockBalances.qtyOnHand}, 0)`;
  if (options.filter === 'out') conditions.push(sql`${onHand} = 0`);
  if (options.filter === 'low') conditions.push(sql`${onHand} <= ${threshold}`);

  const rows = await db
    .select({
      productId: products.id,
      skuCode: products.skuCode,
      name: products.name,
      category: products.category,
      barcode: products.barcode,
      onHand,
      counted: stockOpeningCounts.productId,
    })
    .from(products)
    .leftJoin(
      stockBalances,
      and(eq(stockBalances.productId, products.id), eq(stockBalances.outletId, outletId)),
    )
    .leftJoin(
      stockOpeningCounts,
      and(eq(stockOpeningCounts.productId, products.id), eq(stockOpeningCounts.outletId, outletId)),
    )
    .where(and(...conditions))
    .orderBy(asc(products.sortOrder), asc(products.skuCode));

  const items: StockItem[] = rows.map((row) => ({
    productId: row.productId,
    skuCode: row.skuCode,
    name: row.name,
    category: row.category,
    barcode: row.barcode,
    onHand: Number(row.onHand),
    skuInitialized: row.counted !== null,
  }));
  return {
    outletId: outlet.id,
    outletName: outlet.name,
    initialized: outlet.stockInitializedAt !== null,
    defaultOpeningQty,
    lowStockThreshold: threshold,
    items,
  };
}

/**
 * The one time opening count of an outlet (4.3). Every active SKU must be counted once; zeros are
 * recorded as counts but post no movement. The outlet row is locked so two people cannot both
 * initialize it, and afterwards the wizard is closed for good.
 */
export async function initializeOutlet(
  db: Db,
  context: RequestContext,
  userId: string,
  outletId: string,
  counts: ReadonlyArray<{ productId: string; countedQty: number }>,
  now?: Date,
): Promise<{ outletId: string; skusCounted: number; unitsRecorded: number }> {
  return db.transaction(async (tx) => {
    const [outlet] = await tx.select().from(outlets).where(eq(outlets.id, outletId)).for('update');
    if (!outlet) throw new AppError('NOT_FOUND');
    if (!outlet.isActive) throw new AppError('OUTLET_NOT_ACTIVE');
    if (outlet.stockInitializedAt) throw new AppError('ALREADY_INITIALIZED');

    const active = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.isActive, true));
    const wanted = new Set(active.map((p) => p.id));
    const given = new Map<string, number>();
    for (const count of counts) {
      if (given.has(count.productId) || !wanted.has(count.productId)) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'counts', message: 'unknown_or_duplicate_product' }],
        });
      }
      given.set(count.productId, count.countedQty);
    }
    if (given.size !== wanted.size) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'counts', message: 'every_sku_needed' }],
      });
    }

    await tx.insert(stockOpeningCounts).values(
      [...given].map(([productId, countedQty]) => ({
        outletId,
        productId,
        countedQty,
        countedBy: userId,
      })),
    );
    const movements = [...given]
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => ({
        outletId,
        productId,
        type: 'opening' as const,
        qtyDelta: qty,
        refType: 'opening' as const,
        refId: outletId,
        createdBy: userId,
        ...(now && { at: now }),
      }));
    await recordMovements(tx, movements);
    const unitsRecorded = movements.reduce((sum, m) => sum + m.qtyDelta, 0);

    await tx
      .update(outlets)
      .set({ stockInitializedAt: sql`now()`, initializedBy: userId })
      .where(eq(outlets.id, outletId));
    await writeAudit(tx, context, {
      action: 'stock.opening',
      entityType: 'outlet',
      entityId: outletId,
      after: { skusCounted: given.size, unitsRecorded },
    });
    return { outletId, skusCounted: given.size, unitsRecorded };
  });
}

/** Opening count of one SKU added after the outlet was initialized: once per outlet and SKU. */
export async function initializeSku(
  db: Db,
  context: RequestContext,
  userId: string,
  input: { outletId: string; productId: string; countedQty: number },
): Promise<{ outletId: string; skusCounted: number; unitsRecorded: number }> {
  try {
    return await db.transaction(async (tx) => {
      const [outlet] = await tx
        .select()
        .from(outlets)
        .where(eq(outlets.id, input.outletId))
        .for('update');
      if (!outlet) throw new AppError('NOT_FOUND');
      if (!outlet.isActive) throw new AppError('OUTLET_NOT_ACTIVE');
      if (!outlet.stockInitializedAt) throw new AppError('OUTLET_NOT_INITIALIZED');
      const [product] = await tx.select().from(products).where(eq(products.id, input.productId));
      if (!product) throw new AppError('NOT_FOUND');
      if (!product.isActive) throw new AppError('PRODUCT_INACTIVE', { productIds: [product.id] });

      // the primary key makes this a one time action even under a race
      await tx.insert(stockOpeningCounts).values({
        outletId: input.outletId,
        productId: input.productId,
        countedQty: input.countedQty,
        countedBy: userId,
      });
      if (input.countedQty > 0) {
        await recordMovements(tx, [
          {
            outletId: input.outletId,
            productId: input.productId,
            type: 'opening',
            qtyDelta: input.countedQty,
            refType: 'opening',
            refId: input.outletId,
            createdBy: userId,
          },
        ]);
      }
      await writeAudit(tx, context, {
        action: 'stock.opening_sku',
        entityType: 'outlet',
        entityId: input.outletId,
        after: { productId: input.productId, countedQty: input.countedQty },
      });
      return { outletId: input.outletId, skusCounted: 1, unitsRecorded: input.countedQty };
    });
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) throw new AppError('ALREADY_INITIALIZED');
    throw error;
  }
}
