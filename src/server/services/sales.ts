import { and, desc, eq, inArray, lt, or, type SQL, sql } from 'drizzle-orm';
import { type BusinessDate, businessDateOf, yearMonthOf } from '@/domain/dates';
import { AppError, type ErrorDetails } from '@/domain/errors';
import type { MovementInput } from '@/domain/ledger';
import { positionKey } from '@/domain/ledger';
import { priceCart } from '@/domain/promo/engine';
import type { CartLine, PricingResult } from '@/domain/promo/types';
import { baCanVoid, occurredAtAllowedForSales } from '@/domain/sale-rules';
import type { SaleDto, SaleSummaryDto } from '@/lib/api-schemas-sales';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { SessionUser } from '../auth/sessions';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import {
  orderPromotions,
  outletPrices,
  outlets,
  products,
  promotions,
  salesOrderLines,
  salesOrders,
  stockRequestItems,
  stockRequests,
  users,
} from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { lockBalances, recordMovements } from '../ledger/ledger-service';
import { nextReceiptNo } from '../sales/receipt';
import { getActiveOutlet } from './outlet-session';
import { giftProductIdsOf, giftProductInfo, loadPromotions } from './promotions';
import { likePattern } from './search';
import { getIntSetting } from './settings';
import { notifyMilestone } from './targets';

type OrderRow = typeof salesOrders.$inferSelect;
type LineRow = typeof salesOrderLines.$inferSelect;

export type CreateSaleInput = {
  clientUuid: string;
  outletId: string;
  lines: ReadonlyArray<{ productId: string; qty: number }>;
  clientGrandTotal: number;
  occurredAt?: string | undefined;
  backdatedReason?: string | undefined;
  note?: string | undefined;
};

/** Merges repeated products into one line so the engine and the ledger see one line per SKU. */
function mergeLines(lines: CreateSaleInput['lines']): Array<{ productId: string; qty: number }> {
  const merged = new Map<string, number>();
  for (const line of lines)
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.qty);
  return [...merged].map(([productId, qty]) => ({ productId, qty }));
}

/** Resolved unit prices at a moment: the active outlet override, else the base price (4.4). */
export async function resolveUnitPrices(
  db: Db | Tx,
  outletId: string,
  items: ReadonlyArray<{ id: string; basePrice: number }>,
  at: Date,
): Promise<Map<string, number>> {
  const prices = new Map(items.map((item) => [item.id, item.basePrice]));
  if (items.length === 0) return prices;
  const overrides = await db
    .select({
      productId: outletPrices.productId,
      price: outletPrices.price,
      validFrom: outletPrices.validFrom,
    })
    .from(outletPrices)
    .where(
      and(
        eq(outletPrices.outletId, outletId),
        inArray(
          outletPrices.productId,
          items.map((i) => i.id),
        ),
        sql`${outletPrices.validFrom} <= ${at.toISOString()}::timestamptz`,
        or(
          sql`${outletPrices.validTo} is null`,
          sql`${outletPrices.validTo} > ${at.toISOString()}::timestamptz`,
        ),
      ),
    );
  for (const override of overrides) prices.set(override.productId, override.price);
  return prices;
}

type Actor = Pick<SessionUser, 'id' | 'role'>;

function canVoidNow(
  order: Pick<OrderRow, 'status' | 'createdBy' | 'createdAt' | 'businessDate'>,
  user: Actor,
  now: Date,
  windowMinutes: number,
): boolean {
  if (order.status !== 'completed') return false;
  if (user.role === 'spv') return true;
  return order.createdBy === user.id && baCanVoid(order, now, windowMinutes);
}

export async function toSaleDto(
  db: Db | Tx,
  order: OrderRow,
  user: Actor,
  now: Date,
): Promise<SaleDto> {
  const [meta] = await db
    .select({ outletCode: outlets.code, outletName: outlets.name, createdByName: users.fullName })
    .from(outlets)
    .innerJoin(users, eq(users.id, order.createdBy))
    .where(eq(outlets.id, order.outletId));
  const lines = await db
    .select()
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, order.id))
    .orderBy(salesOrderLines.isGift, salesOrderLines.createdAt, salesOrderLines.id);
  const basket = await db
    .select()
    .from(orderPromotions)
    .innerJoin(promotions, eq(promotions.id, orderPromotions.promotionId))
    .where(and(eq(orderPromotions.orderId, order.id), eq(orderPromotions.scope, 'basket')));
  const windowMinutes = await getIntSetting(db, 'void_window_minutes', 30);

  return {
    id: order.id,
    receiptNo: order.receiptNo,
    clientUuid: order.clientUuid,
    outletId: order.outletId,
    outletCode: meta?.outletCode ?? '',
    outletName: meta?.outletName ?? '',
    createdBy: order.createdBy,
    createdByName: meta?.createdByName ?? '',
    occurredAt: order.occurredAt.toISOString(),
    createdAt: order.createdAt.toISOString(),
    businessDate: order.businessDate,
    status: order.status as 'completed' | 'voided',
    grossSubtotal: order.grossSubtotal,
    discountTotal: order.discountTotal,
    grandTotal: order.grandTotal,
    note: order.note,
    isBackdated: order.isBackdated,
    backdatedReason: order.backdatedReason,
    voidedAt: order.voidedAt ? order.voidedAt.toISOString() : null,
    voidReason: order.voidReason,
    canVoid: canVoidNow(order, user, now, windowMinutes),
    lines: lines.map((line: LineRow) => ({
      id: line.id,
      productId: line.productId,
      skuCode: line.skuCodeSnapshot,
      name: line.productNameSnapshot,
      qty: line.qty,
      unitPrice: line.unitPrice,
      lineSubtotal: line.lineSubtotal,
      lineDiscount: line.lineDiscount,
      basketDiscountAlloc: line.basketDiscountAlloc,
      lineTotal: line.lineTotal,
      isGift: line.isGift,
      promotions: line.appliedPromotions as SaleDto['lines'][number]['promotions'],
    })),
    basketPromotions: basket.map((row) => ({
      promotionId: row.order_promotions.promotionId,
      name: row.promotions.name,
      type: row.promotions.type as SaleDto['basketPromotions'][number]['type'],
      amount: row.order_promotions.amount,
    })),
  };
}

async function findExisting(db: Db | Tx, userId: string, clientUuid: string) {
  const [existing] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.createdBy, userId), eq(salesOrders.clientUuid, clientUuid)));
  return existing ?? null;
}

/**
 * Records a sale (4.4). The server is authoritative: it re-prices the cart and re-applies the
 * promotions, and refuses with PRICE_CHANGED (carrying the new pricing) if the total the screen
 * showed differs. A retry with the same clientUuid returns the original sale and writes nothing.
 *
 * Order inside the transaction matters: balances and capped promotions are locked in sorted
 * order, the ledger is written, and the receipt counter, which serializes one outlet's sales for
 * the day, is bumped last.
 */
export async function createSale(
  db: Db,
  context: RequestContext,
  user: SessionUser,
  input: CreateSaleInput,
  now: Date,
): Promise<{ sale: SaleDto; replayed: boolean }> {
  const replay = async () => {
    const existing = await findExisting(db, user.id, input.clientUuid);
    return existing ? { sale: await toSaleDto(db, existing, user, now), replayed: true } : null;
  };
  const earlier = await replay();
  if (earlier) return earlier;

  const isSupervisor = user.role === 'spv';
  let occurredAt = now;
  let isBackdated = false;
  if (isSupervisor) {
    // A supervisor records only backdated corrections; the normal sale is the BA's.
    if (!input.occurredAt || !input.backdatedReason) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [
          { path: input.occurredAt ? 'backdatedReason' : 'occurredAt', message: 'required' },
        ],
      });
    }
    occurredAt = new Date(input.occurredAt);
    if (occurredAt.getTime() >= now.getTime()) throw new AppError('OCCURRED_AT_INVALID');
    isBackdated = true;
  } else {
    const active = await getActiveOutlet(db, user.id, now);
    if (!active || active.outlet.id !== input.outletId) throw new AppError('OUTLET_NOT_ACTIVE');
    if (input.occurredAt) {
      occurredAt = new Date(input.occurredAt);
      if (!occurredAtAllowedForSales(occurredAt, now)) throw new AppError('OCCURRED_AT_INVALID');
    }
  }
  const pricingAt = isBackdated ? occurredAt : now;
  const businessDate: BusinessDate = businessDateOf(occurredAt);
  const lines = mergeLines(input.lines);
  const orderId = newId();

  try {
    const sale = await db.transaction(async (tx) => {
      const [outlet] = await tx.select().from(outlets).where(eq(outlets.id, input.outletId));
      if (!outlet) throw new AppError('NOT_FOUND');
      if (!outlet.isActive) throw new AppError('OUTLET_NOT_ACTIVE');
      if (!outlet.stockInitializedAt) throw new AppError('OUTLET_NOT_INITIALIZED');

      const productRows = await tx
        .select()
        .from(products)
        .where(
          inArray(
            products.id,
            lines.map((l) => l.productId),
          ),
        );
      const byId = new Map(productRows.map((p) => [p.id, p]));
      const bad = lines.filter((l) => !byId.get(l.productId)?.isActive).map((l) => l.productId);
      if (bad.length > 0) throw new AppError('PRODUCT_INACTIVE', { productIds: bad });

      const prices = await resolveUnitPrices(
        tx,
        outlet.id,
        productRows.map((p) => ({ id: p.id, basePrice: p.basePrice })),
        pricingAt,
      );
      const promoList = await loadPromotions(tx, outlet.id, pricingAt, { lockLimited: true });
      const giftIds = giftProductIdsOf(promoList);
      const giftProducts = await giftProductInfo(tx, giftIds);

      // Lock every stock position this sale may touch, then decide on gifts with the locked numbers.
      const wanted = [...new Set([...lines.map((l) => l.productId), ...giftIds])].map(
        (productId) => ({
          outletId: outlet.id,
          productId,
        }),
      );
      const onHand = await lockBalances(tx, wanted);
      const cartQty = new Map(lines.map((l) => [l.productId, l.qty]));
      const giftStock: Record<string, number> = {};
      for (const productId of giftIds) {
        giftStock[productId] =
          (onHand.get(positionKey(outlet.id, productId)) ?? 0) - (cartQty.get(productId) ?? 0);
      }

      const cart: CartLine[] = lines.map((line) => {
        const product = byId.get(line.productId);
        if (!product) throw new AppError('PRODUCT_INACTIVE', { productIds: [line.productId] });
        return {
          productId: product.id,
          skuCode: product.skuCode,
          name: product.name,
          category: product.category,
          qty: line.qty,
          unitPrice: prices.get(product.id) ?? product.basePrice,
        };
      });
      const priced = priceCart({
        outletId: outlet.id,
        at: pricingAt,
        lines: cart,
        promotions: promoList,
        giftStock,
        giftProducts,
      });

      if (priced.grandTotal !== input.clientGrandTotal) {
        throw new AppError('PRICE_CHANGED', { pricing: priced as unknown as ErrorDetails[string] });
      }

      // Ledger first (it can refuse with STOCK_INSUFFICIENT), then the receipt number.
      const movements: MovementInput[] = [
        ...priced.lines.map((line) => ({
          outletId: outlet.id,
          productId: line.productId,
          type: 'sale' as const,
          qtyDelta: -line.qty,
          refType: 'sales_order' as const,
          refId: orderId,
          createdBy: user.id,
          at: now,
        })),
        ...priced.gifts.map((gift) => ({
          outletId: outlet.id,
          productId: gift.productId,
          type: 'gift_out' as const,
          qtyDelta: -gift.qty,
          refType: 'sales_order' as const,
          refId: orderId,
          createdBy: user.id,
          at: now,
        })),
      ];
      await recordMovements(tx, movements);
      const receiptNo = await nextReceiptNo(tx, outlet.id, businessDate);

      await tx.insert(salesOrders).values({
        id: orderId,
        receiptNo,
        clientUuid: input.clientUuid,
        outletId: outlet.id,
        createdBy: user.id,
        createdAt: now,
        occurredAt,
        businessDate,
        status: 'completed',
        grossSubtotal: priced.grossSubtotal,
        discountTotal: priced.discountTotal,
        grandTotal: priced.grandTotal,
        note: input.note ?? null,
        isBackdated,
        backdatedReason: isBackdated ? (input.backdatedReason ?? null) : null,
      });
      await insertLines(tx, orderId, priced);
      await insertOrderPromotions(tx, orderId, priced);

      await writeAudit(tx, context, {
        action: isBackdated ? 'sale.create_backdated' : 'sale.create',
        entityType: 'sales_order',
        entityId: orderId,
        after: {
          receiptNo,
          outletId: outlet.id,
          grandTotal: priced.grandTotal,
          units: priced.lines.reduce((sum, l) => sum + l.qty, 0),
          ...(isBackdated && {
            occurredAt: occurredAt.toISOString(),
            reason: input.backdatedReason ?? null,
          }),
        },
      });

      // target milestones (50, 80, 100 percent) are announced in the same transaction
      if (!isBackdated) await notifyMilestone(tx, user.id, yearMonthOf(occurredAt), now);

      const [created] = await tx.select().from(salesOrders).where(eq(salesOrders.id, orderId));
      if (!created) throw new Error('sale vanished inside its own transaction');
      return toSaleDto(tx, created, user, now);
    });
    return { sale, replayed: false };
  } catch (error) {
    // Two requests with the same key at once: one wins, the other returns the winner's sale.
    if (
      pgCode(error) === PG_UNIQUE_VIOLATION &&
      pgConstraint(error) === 'sales_orders_client_uuid_key'
    ) {
      const winner = await replay();
      if (winner) return winner;
    }
    throw error;
  }
}

async function insertLines(tx: Tx, orderId: string, priced: PricingResult): Promise<void> {
  const rows = priced.lines.map((line) => ({
    id: newId(),
    orderId,
    productId: line.productId,
    skuCodeSnapshot: line.skuCode,
    productNameSnapshot: line.name,
    qty: line.qty,
    unitPrice: line.unitPrice,
    lineSubtotal: line.subtotal,
    lineDiscount: line.lineDiscount,
    basketDiscountAlloc: line.basketDiscountAlloc,
    lineTotal: line.total,
    appliedPromotions: line.applied,
    isGift: false,
  }));
  const gifts = priced.gifts.map((gift) => ({
    id: newId(),
    orderId,
    productId: gift.productId,
    skuCodeSnapshot: gift.skuCode,
    productNameSnapshot: gift.name,
    qty: gift.qty,
    unitPrice: 0,
    lineSubtotal: 0,
    lineDiscount: 0,
    basketDiscountAlloc: 0,
    lineTotal: 0,
    appliedPromotions: [
      {
        promotionId: gift.promotionId,
        name: gift.promotionName,
        type: 'GIFT_WITH_PURCHASE',
        amount: 0,
      },
    ],
    isGift: true,
  }));
  await tx.insert(salesOrderLines).values([...rows, ...gifts]);
}

/** Flat per promotion amounts (one row per promotion and scope) and the use counters. */
async function insertOrderPromotions(
  tx: Tx,
  orderId: string,
  priced: PricingResult,
): Promise<void> {
  const totals = new Map<
    string,
    {
      promotionId: string;
      scope: 'line' | 'basket' | 'gift';
      amount: number;
      detail: Record<string, unknown>;
    }
  >();
  const add = (
    promotionId: string,
    scope: 'line' | 'basket' | 'gift',
    amount: number,
    detail: Record<string, unknown> = {},
  ) => {
    const key = `${promotionId}:${scope}`;
    const entry = totals.get(key) ?? { promotionId, scope, amount: 0, detail };
    entry.amount += amount;
    totals.set(key, entry);
  };
  for (const line of priced.lines) {
    for (const applied of line.applied) add(applied.promotionId, 'line', applied.amount);
  }
  for (const applied of priced.basket) add(applied.promotionId, 'basket', applied.amount);
  for (const gift of priced.gifts)
    add(gift.promotionId, 'gift', 0, { productId: gift.productId, qty: gift.qty });
  if (totals.size === 0) return;

  await tx
    .insert(orderPromotions)
    .values([...totals.values()].map((entry) => ({ orderId, ...entry })));
  const used = [...new Set([...totals.values()].map((t) => t.promotionId))];
  await tx
    .update(promotions)
    .set({ usesCount: sql`${promotions.usesCount} + 1` })
    .where(inArray(promotions.id, used));
}

export async function getSale(db: Db, user: SessionUser, id: string, now: Date): Promise<SaleDto> {
  const [order] = await db.select().from(salesOrders).where(eq(salesOrders.id, id));
  // A BA never learns that someone else's sale exists.
  if (!order || (user.role === 'sales' && order.createdBy !== user.id))
    throw new AppError('NOT_FOUND');
  return toSaleDto(db, order, user, now);
}

export async function listSales(
  db: Db,
  user: SessionUser,
  options: {
    limit: number;
    cursor?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    status?: 'completed' | 'voided' | undefined;
    outletId?: string | undefined;
    userId?: string | undefined;
    q?: string | undefined;
  },
  now: Date,
): Promise<{ items: SaleSummaryDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (user.role === 'sales') conditions.push(eq(salesOrders.createdBy, user.id));
  else if (options.userId) conditions.push(eq(salesOrders.createdBy, options.userId));
  if (options.outletId && user.role === 'spv')
    conditions.push(eq(salesOrders.outletId, options.outletId));
  if (options.from) conditions.push(sql`${salesOrders.businessDate} >= ${options.from}`);
  if (options.to) conditions.push(sql`${salesOrders.businessDate} <= ${options.to}`);
  if (options.status) conditions.push(eq(salesOrders.status, options.status));
  if (options.q) conditions.push(sql`${salesOrders.receiptNo} ilike ${likePattern(options.q)}`);
  if (options.cursor) {
    const [at, id] = decodeCursor(options.cursor, 2) as [string, string];
    const before = or(
      lt(salesOrders.createdAt, new Date(at)),
      and(eq(salesOrders.createdAt, new Date(at)), lt(salesOrders.id, id)),
    );
    if (before) conditions.push(before);
  }
  const windowMinutes = await getIntSetting(db, 'void_window_minutes', 30);
  const units = sql<number>`coalesce((select sum(l.qty) from sales_order_lines l where l.order_id = ${salesOrders.id} and l.is_gift = false), 0)`;
  const rows = await db
    .select({ order: salesOrders, outletName: outlets.name, createdByName: users.fullName, units })
    .from(salesOrders)
    .innerJoin(outlets, eq(outlets.id, salesOrders.outletId))
    .innerJoin(users, eq(users.id, salesOrders.createdBy))
    .where(and(...conditions))
    .orderBy(desc(salesOrders.createdAt), desc(salesOrders.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(({ order, outletName, createdByName, units: unitCount }) => ({
      id: order.id,
      receiptNo: order.receiptNo,
      outletId: order.outletId,
      outletName,
      createdBy: order.createdBy,
      createdByName,
      createdAt: order.createdAt.toISOString(),
      businessDate: order.businessDate,
      status: order.status as 'completed' | 'voided',
      units: Number(unitCount),
      grandTotal: order.grandTotal,
      canVoid: canVoidNow(order, user, now, windowMinutes),
    })),
    nextCursor:
      hasMore && last ? encodeCursor([last.order.createdAt.toISOString(), last.order.id]) : null,
  };
}

/**
 * Voids a whole sale (4.6): `void_sale` movements put back every unit that left, gifts included,
 * and the order changes status with who, when and why. A BA may do it for their own sale inside
 * the window on the same business day; after that only a request to a supervisor (Phase 4).
 */
export async function voidSale(
  db: Db,
  context: RequestContext,
  user: SessionUser,
  id: string,
  reason: string,
  now: Date,
): Promise<SaleDto> {
  return db.transaction((tx) => voidSaleTx(tx, context, user, id, reason, now));
}

/** The void itself, for callers that already hold a transaction (approving a void request). */
export async function voidSaleTx(
  tx: Tx,
  context: RequestContext,
  user: Actor & { id: string },
  id: string,
  reason: string,
  now: Date,
): Promise<SaleDto> {
  return (async () => {
    const [order] = await tx.select().from(salesOrders).where(eq(salesOrders.id, id)).for('update');
    if (!order || (user.role === 'sales' && order.createdBy !== user.id))
      throw new AppError('NOT_FOUND');
    if (order.status === 'voided') throw new AppError('ALREADY_VOIDED');
    if (user.role === 'sales') {
      const windowMinutes = await getIntSetting(tx, 'void_window_minutes', 30);
      if (!baCanVoid(order, now, windowMinutes)) throw new AppError('VOID_NOT_ALLOWED');
    }

    // A sale that already had units returned and refunded cannot also be voided: the voided
    // sale would put every unit back on top of the returned ones (edge case 8).
    const [returned] = await tx
      .select({ id: stockRequestItems.id })
      .from(stockRequestItems)
      .innerJoin(stockRequests, eq(stockRequests.id, stockRequestItems.requestId))
      .where(
        and(
          eq(stockRequestItems.orderId, id),
          eq(stockRequests.type, 'return'),
          eq(stockRequests.status, 'approved'),
          sql`${stockRequestItems.approvedQty} > 0`,
        ),
      )
      .limit(1);
    if (returned) throw new AppError('CONFLICT', { reason: 'has_returns' });

    // Same lock order as createSale: promotions first (in id order), then stock balances.
    const used = await tx
      .selectDistinct({ promotionId: orderPromotions.promotionId })
      .from(orderPromotions)
      .where(eq(orderPromotions.orderId, id));
    if (used.length > 0) {
      const usedIds = used.map((u) => u.promotionId);
      await tx
        .select({ id: promotions.id })
        .from(promotions)
        .where(inArray(promotions.id, usedIds))
        .orderBy(promotions.id)
        .for('update');
      // a voided sale gives its promotion uses back
      await tx
        .update(promotions)
        .set({ usesCount: sql`greatest(${promotions.usesCount} - 1, 0)` })
        .where(inArray(promotions.id, usedIds));
    }

    const lines = await tx.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, id));
    await recordMovements(
      tx,
      lines.map((line) => ({
        outletId: order.outletId,
        productId: line.productId,
        type: 'void_sale' as const,
        qtyDelta: line.qty,
        refType: 'sales_order' as const,
        refId: order.id,
        createdBy: user.id,
        at: now,
      })),
    );
    await tx
      .update(salesOrders)
      .set({ status: 'voided', voidedAt: now, voidedBy: user.id, voidReason: reason })
      .where(eq(salesOrders.id, id));
    await writeAudit(tx, context, {
      action: 'sale.void',
      entityType: 'sales_order',
      entityId: id,
      before: { status: 'completed' },
      after: { status: 'voided', reason, receiptNo: order.receiptNo },
    });
    const [updated] = await tx.select().from(salesOrders).where(eq(salesOrders.id, id));
    if (!updated) throw new Error('sale vanished inside its own transaction');
    return toSaleDto(tx, updated, user, now);
  })();
}
