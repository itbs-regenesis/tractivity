import { randomUUID } from 'node:crypto';
import type { Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import {
  orderPromotions,
  salesOrderLines,
  salesOrders,
  stockBalances,
  stockMovements,
  stockRequestItems,
  stockRequests,
} from '../../src/server/db/schema';

/** Jakarta is UTC+7: the business date of an instant, for fixtures written by hand. */
export function jakartaDate(at: string): string {
  return new Date(new Date(at).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

export type SaleFixture = {
  userId: string;
  outletId: string;
  /** Instant of the sale; the business date is derived from it in Jakarta time. */
  at: string;
  productId: string;
  qty: number;
  unitPrice: number;
  discount?: number;
  status?: 'completed' | 'voided';
  voidedAt?: string;
  giftProductId?: string;
  giftQty?: number;
  promotionId?: string;
};

let counter = 0;

/** Inserts a finished sale straight into the tables so date, status and amounts are exact. */
export async function insertSale(db: Db, f: SaleFixture) {
  const orderId = newId();
  counter += 1;
  const discount = f.discount ?? 0;
  const subtotal = f.qty * f.unitPrice;
  const voided = f.status === 'voided';
  await db.insert(salesOrders).values({
    id: orderId,
    receiptNo: `FX-${counter}-${orderId.slice(-8)}`,
    clientUuid: randomUUID(),
    outletId: f.outletId,
    createdBy: f.userId,
    createdAt: new Date(f.at),
    occurredAt: new Date(f.at),
    businessDate: jakartaDate(f.at),
    status: voided ? 'voided' : 'completed',
    grossSubtotal: subtotal,
    discountTotal: discount,
    grandTotal: subtotal - discount,
    voidedAt: voided ? new Date(f.voidedAt ?? f.at) : null,
    voidedBy: voided ? f.userId : null,
    voidReason: voided ? 'fixture' : null,
  });
  const lineId = newId();
  await db.insert(salesOrderLines).values({
    id: lineId,
    orderId,
    productId: f.productId,
    skuCodeSnapshot: 'FX',
    productNameSnapshot: 'Fixture',
    qty: f.qty,
    unitPrice: f.unitPrice,
    lineSubtotal: subtotal,
    lineDiscount: discount,
    lineTotal: subtotal - discount,
    appliedPromotions: f.promotionId
      ? [{ promotionId: f.promotionId, name: 'Fixture', type: 'PERCENT_OFF', amount: discount }]
      : [],
  });
  if (f.giftProductId && f.giftQty) {
    await db.insert(salesOrderLines).values({
      id: newId(),
      orderId,
      productId: f.giftProductId,
      skuCodeSnapshot: 'GIFT',
      productNameSnapshot: 'Hadiah',
      qty: f.giftQty,
      unitPrice: 0,
      lineSubtotal: 0,
      lineDiscount: 0,
      lineTotal: 0,
      isGift: true,
    });
  }
  if (f.promotionId) {
    await db.insert(orderPromotions).values({
      orderId,
      promotionId: f.promotionId,
      scope: 'line',
      amount: discount,
    });
  }
  return { orderId, lineId };
}

export type ReturnFixture = {
  userId: string;
  outletId: string;
  orderId: string;
  lineId: string;
  productId: string;
  qty: number;
  condition: 'resalable' | 'damaged';
  refund: number;
  status: 'approved' | 'pending' | 'rejected';
  decidedAt: string;
};

export async function insertReturn(db: Db, f: ReturnFixture) {
  const id = newId();
  const decided = f.status !== 'pending';
  await db.insert(stockRequests).values({
    id,
    type: 'return',
    outletId: f.outletId,
    requestedBy: f.userId,
    status: f.status,
    decidedBy: decided ? f.userId : null,
    decidedAt: decided ? new Date(f.decidedAt) : null,
    decisionNote: f.status === 'rejected' ? 'fixture' : null,
  });
  await db.insert(stockRequestItems).values({
    id: newId(),
    requestId: id,
    productId: f.productId,
    requestedQty: f.qty,
    approvedQty: f.status === 'approved' ? f.qty : null,
    orderId: f.orderId,
    orderLineId: f.lineId,
    condition: f.condition,
    refundAmount: f.status === 'approved' ? f.refund : null,
  });
}

/** Ledger rows at exact instants, and the balance that equals their sum. */
export async function insertMovements(
  db: Db,
  input: {
    outletId: string;
    productId: string;
    userId: string;
    rows: Array<{
      at: string;
      type: 'opening' | 'sale' | 'restock_in' | 'adjustment';
      delta: number;
    }>;
  },
) {
  let total = 0;
  for (const row of input.rows) {
    total += row.delta;
    await db.insert(stockMovements).values({
      id: newId(),
      outletId: input.outletId,
      productId: input.productId,
      type: row.type,
      qtyDelta: row.delta,
      refType: row.type === 'opening' ? 'opening' : 'direct_entry',
      reason: row.type === 'adjustment' ? 'fixture' : null,
      createdBy: input.userId,
      createdAt: new Date(row.at),
    });
  }
  await db
    .insert(stockBalances)
    .values({ outletId: input.outletId, productId: input.productId, qtyOnHand: total })
    .onConflictDoUpdate({
      target: [stockBalances.outletId, stockBalances.productId],
      set: { qtyOnHand: total },
    });
  return total;
}
