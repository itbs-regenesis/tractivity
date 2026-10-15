import { eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '@/domain/errors';
import { type MovementInput, positionKey } from '@/domain/ledger';
import type { directEntryBody } from '@/lib/api-schemas-requests';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { outlets, products } from '../db/schema';
import { lockBalances, recordMovements } from '../ledger/ledger-service';

type Body = z.infer<typeof directEntryBody>;

/**
 * A supervisor posts a restock or an adjustment at once, with a reason (4.7). The change goes
 * through the same ledger as everything else; an adjustment is stated as the counted quantity
 * and the movement is the difference against the balance read under lock.
 */
export async function directStockEntry(
  db: Db,
  context: RequestContext,
  spvId: string,
  body: Body,
  now?: Date,
): Promise<{ outletId: string; movements: number; units: number }> {
  return db.transaction(async (tx) => {
    const [outlet] = await tx.select().from(outlets).where(eq(outlets.id, body.outletId));
    if (!outlet) throw new AppError('NOT_FOUND');
    if (!outlet.isActive) throw new AppError('OUTLET_NOT_ACTIVE');
    if (!outlet.stockInitializedAt) throw new AppError('OUTLET_NOT_INITIALIZED');

    const ids = body.items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'items', message: 'duplicate_product' }],
      });
    }
    const found = await tx.select().from(products).where(inArray(products.id, ids));
    const bad = ids.filter((id) => !found.find((p) => p.id === id)?.isActive);
    if (bad.length > 0) throw new AppError('PRODUCT_INACTIVE', { productIds: bad });

    const batchId = newId();
    const movements: MovementInput[] = [];
    if (body.kind === 'restock') {
      for (const item of body.items) {
        movements.push({
          outletId: outlet.id,
          productId: item.productId,
          type: 'restock_in',
          qtyDelta: item.qty,
          refType: 'direct_entry',
          refId: batchId,
          reason: body.reason,
          createdBy: spvId,
          ...(now && { at: now }),
        });
      }
    } else {
      const locked = await lockBalances(
        tx,
        ids.map((productId) => ({ outletId: outlet.id, productId })),
      );
      const reason = [body.reason, body.note].filter(Boolean).join(': ');
      for (const item of body.items) {
        const delta = item.countedQty - (locked.get(positionKey(outlet.id, item.productId)) ?? 0);
        if (delta === 0) continue;
        movements.push({
          outletId: outlet.id,
          productId: item.productId,
          type: 'adjustment',
          qtyDelta: delta,
          refType: 'direct_entry',
          refId: batchId,
          reason,
          createdBy: spvId,
          ...(now && { at: now }),
        });
      }
    }
    await recordMovements(tx, movements);
    const units = movements.reduce((sum, m) => sum + Math.abs(m.qtyDelta), 0);
    await writeAudit(tx, context, {
      action: body.kind === 'restock' ? 'stock.direct_restock' : 'stock.direct_adjustment',
      entityType: 'outlet',
      entityId: outlet.id,
      after: { batchId, movements: movements.length, units, reason: body.reason },
    });
    return { outletId: outlet.id, movements: movements.length, units };
  });
}
