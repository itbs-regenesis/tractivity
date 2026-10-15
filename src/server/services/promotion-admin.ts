import { and, asc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '@/domain/errors';
import { priceCart } from '@/domain/promo/engine';
import { PARAMS_SCHEMAS, type Promotion } from '@/domain/promo/types';
import type {
  PromotionAdminDto,
  promotionBody,
  SimulateResultDto,
  simulateBody,
} from '@/lib/api-schemas-admin';
import { explain } from '@/lib/i18n/promo';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  outlets,
  products,
  promotionOutlets,
  promotionProducts,
  promotions,
  stockBalances,
  users,
} from '../db/schema';
import { giftProductIdsOf, giftProductInfo, loadPromotions } from './promotions';
import { resolveUnitPrices } from './sales';

type Body = z.infer<typeof promotionBody>;
type SimulateBody = z.infer<typeof simulateBody>;
type Row = typeof promotions.$inferSelect;

async function toDtos(db: Db | Tx, rows: Row[]): Promise<PromotionAdminDto[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [outletLinks, productLinks, owners] = await Promise.all([
    db.select().from(promotionOutlets).where(inArray(promotionOutlets.promotionId, ids)),
    db
      .select()
      .from(promotionProducts)
      .where(
        and(inArray(promotionProducts.promotionId, ids), eq(promotionProducts.role, 'eligible')),
      ),
    db.select({ id: users.id, name: users.fullName }).from(users),
  ]);
  const names = new Map(owners.map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    type: r.type as PromotionAdminDto['type'],
    status: r.status as PromotionAdminDto['status'],
    params: r.params as Record<string, unknown>,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    daysOfWeek: r.daysOfWeek,
    allOutlets: r.allOutlets,
    outletIds: outletLinks.filter((l) => l.promotionId === r.id).map((l) => l.outletId),
    eligibleProductIds: productLinks.filter((l) => l.promotionId === r.id).map((l) => l.productId),
    priority: r.priority,
    stackingMode: r.stackingMode as PromotionAdminDto['stackingMode'],
    maxTotalUses: r.maxTotalUses,
    usesCount: r.usesCount,
    createdByName: names.get(r.createdBy) ?? '',
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listPromotionsAdmin(db: Db): Promise<PromotionAdminDto[]> {
  const rows = await db
    .select()
    .from(promotions)
    .orderBy(asc(promotions.status), asc(promotions.priority), asc(promotions.name));
  return toDtos(db, rows);
}

function invalid(path: string, message: string): AppError {
  return new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
}

const LEVEL: Record<string, string> = {
  PERCENT_OFF: 'line',
  AMOUNT_OFF_PER_UNIT: 'line',
  FIXED_UNIT_PRICE: 'line',
  TIERED_QTY: 'line',
  BUY_X_GET_Y: 'claim',
  BUNDLE_PRICE: 'claim',
  BASKET_PERCENT: 'basket',
  BASKET_AMOUNT: 'basket',
  GIFT_WITH_PURCHASE: 'gift',
};

type Scope = Pick<
  PromotionAdminDto,
  | 'id'
  | 'name'
  | 'type'
  | 'status'
  | 'startsAt'
  | 'endsAt'
  | 'allOutlets'
  | 'outletIds'
  | 'eligibleProductIds'
  | 'priority'
  | 'stackingMode'
  | 'daysOfWeek'
>;

/** True when the two promotions can both apply to the same sale (period, days, outlet, SKUs). */
function overlaps(a: Scope, b: Scope): { skus: boolean } | null {
  if (a.startsAt >= b.endsAt || b.startsAt >= a.endsAt) return null;
  if (a.daysOfWeek && b.daysOfWeek && !a.daysOfWeek.some((d) => b.daysOfWeek?.includes(d))) {
    return null;
  }
  if (!a.allOutlets && !b.allOutlets && !a.outletIds.some((o) => b.outletIds.includes(o))) {
    return null;
  }
  const allSkusA = a.eligibleProductIds.length === 0;
  const allSkusB = b.eligibleProductIds.length === 0;
  const skus =
    allSkusA || allSkusB || a.eligibleProductIds.some((p) => b.eligibleProductIds.includes(p));
  return { skus };
}

export function conflictsWith(
  saved: Scope,
  others: Scope[],
): Array<{
  promotionId: string;
  name: string;
  reason: 'same_priority_exclusive' | 'same_skus_exclusive';
}> {
  const warnings: Array<{
    promotionId: string;
    name: string;
    reason: 'same_priority_exclusive' | 'same_skus_exclusive';
  }> = [];
  if (saved.status !== 'active' && saved.status !== 'draft') return warnings;
  for (const other of others) {
    if (other.id === saved.id || other.status !== 'active') continue;
    if (LEVEL[other.type] !== LEVEL[saved.type]) continue;
    if (saved.stackingMode !== 'EXCLUSIVE' || other.stackingMode !== 'EXCLUSIVE') continue;
    const overlap = overlaps(saved, other);
    if (!overlap?.skus) continue;
    // the engine breaks a tie by priority and then age; the same priority makes the winner depend on age
    if (other.priority === saved.priority) {
      warnings.push({ promotionId: other.id, name: other.name, reason: 'same_priority_exclusive' });
    } else if (other.type === saved.type) {
      warnings.push({ promotionId: other.id, name: other.name, reason: 'same_skus_exclusive' });
    }
  }
  return warnings;
}

async function checkReferences(tx: Db | Tx, body: Body): Promise<void> {
  const parsed = PARAMS_SCHEMAS[body.type].safeParse(body.params);
  if (!parsed.success) {
    throw new AppError('VALIDATION_FAILED', {
      fields: parsed.error.issues.map((i) => ({
        path: `params.${i.path.join('.')}`,
        message: i.message,
      })),
    });
  }
  if (new Date(body.endsAt) <= new Date(body.startsAt)) throw invalid('endsAt', 'before_start');
  if (!body.allOutlets && body.outletIds.length === 0) throw invalid('outletIds', 'required');
  if (body.outletIds.length > 0) {
    const found = await tx
      .select({ id: outlets.id })
      .from(outlets)
      .where(inArray(outlets.id, body.outletIds));
    if (found.length !== new Set(body.outletIds).size) throw invalid('outletIds', 'unknown_outlet');
  }
  const productIds = [
    ...new Set([
      ...body.eligibleProductIds,
      ...productIdsInParams(body.type, parsed.data as Record<string, unknown>),
    ]),
  ];
  if (productIds.length > 0) {
    const found = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, productIds));
    if (found.length !== productIds.length) throw invalid('params', 'unknown_product');
  }
}

/** Products a promotion's parameters point at (gift, reward, bundle items). */
function productIdsInParams(type: string, params: Record<string, unknown>): string[] {
  const ids: string[] = [];
  const add = (value: unknown) => typeof value === 'string' && ids.push(value);
  if (type === 'GIFT_WITH_PURCHASE') {
    add(params.giftProductId);
    add(params.requiredProductId);
  }
  if (type === 'BUY_X_GET_Y') add(params.rewardProductId);
  if (type === 'BUNDLE_PRICE' && Array.isArray(params.items)) {
    for (const item of params.items as Array<{ productId?: unknown }>) add(item.productId);
  }
  return ids;
}

export async function savePromotion(
  db: Db,
  context: RequestContext,
  userId: string,
  promotionId: string | null,
  body: Body,
): Promise<{ promotion: PromotionAdminDto; warnings: ReturnType<typeof conflictsWith> }> {
  return db.transaction(async (tx) => {
    await checkReferences(tx, body);
    const parsed = PARAMS_SCHEMAS[body.type].parse(body.params);

    let before: PromotionAdminDto | null = null;
    let id = promotionId;
    if (id) {
      const [existing] = await tx
        .select()
        .from(promotions)
        .where(eq(promotions.id, id))
        .for('update');
      if (!existing) throw new AppError('NOT_FOUND');
      before = (await toDtos(tx, [existing]))[0] ?? null;
      await tx
        .update(promotions)
        .set({
          name: body.name,
          description: body.description ?? null,
          type: body.type,
          status: body.status,
          params: parsed,
          startsAt: new Date(body.startsAt),
          endsAt: new Date(body.endsAt),
          daysOfWeek: body.daysOfWeek,
          allOutlets: body.allOutlets,
          priority: body.priority,
          stackingMode: body.stackingMode,
          maxTotalUses: body.maxTotalUses,
        })
        .where(eq(promotions.id, id));
      await tx.delete(promotionOutlets).where(eq(promotionOutlets.promotionId, id));
      await tx.delete(promotionProducts).where(eq(promotionProducts.promotionId, id));
    } else {
      id = newId();
      await tx.insert(promotions).values({
        id,
        name: body.name,
        description: body.description ?? null,
        type: body.type,
        status: body.status,
        params: parsed,
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        daysOfWeek: body.daysOfWeek,
        allOutlets: body.allOutlets,
        priority: body.priority,
        stackingMode: body.stackingMode,
        maxTotalUses: body.maxTotalUses,
        createdBy: userId,
      });
    }
    if (!body.allOutlets && body.outletIds.length > 0) {
      await tx
        .insert(promotionOutlets)
        .values(
          [...new Set(body.outletIds)].map((outletId) => ({ promotionId: id as string, outletId })),
        );
    }
    if (body.eligibleProductIds.length > 0) {
      await tx.insert(promotionProducts).values(
        [...new Set(body.eligibleProductIds)].map((productId) => ({
          promotionId: id as string,
          productId,
          role: 'eligible',
        })),
      );
    }

    const [row] = await tx.select().from(promotions).where(eq(promotions.id, id));
    if (!row) throw new Error('promotion vanished inside its own transaction');
    const [saved] = await toDtos(tx, [row]);
    if (!saved) throw new Error('promotion has no dto');
    const everything = await toDtos(tx, await tx.select().from(promotions));

    await writeAudit(tx, context, {
      action: promotionId ? 'promotion.update' : 'promotion.create',
      entityType: 'promotion',
      entityId: id,
      before,
      after: saved,
    });
    return { promotion: saved, warnings: conflictsWith(saved, everything) };
  });
}

export async function setPromotionStatus(
  db: Db,
  context: RequestContext,
  id: string,
  status: Body['status'],
): Promise<PromotionAdminDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(promotions)
      .where(eq(promotions.id, id))
      .for('update');
    if (!existing) throw new AppError('NOT_FOUND');
    await tx.update(promotions).set({ status }).where(eq(promotions.id, id));
    await writeAudit(tx, context, {
      action: 'promotion.status',
      entityType: 'promotion',
      entityId: id,
      before: { status: existing.status },
      after: { status },
    });
    const [row] = await tx.select().from(promotions).where(eq(promotions.id, id));
    const [dto] = await toDtos(tx, row ? [row] : []);
    if (!dto) throw new Error('promotion has no dto');
    return dto;
  });
}

/**
 * The promotion simulator (4.5): the same engine and the same price and stock rules as a real
 * sale, with nothing saved. An optional draft promotion is added to the running ones, so a
 * supervisor can see exactly what it would do before saving it.
 */
export async function simulate(db: Db, body: SimulateBody): Promise<SimulateResultDto> {
  const at = new Date(body.at);
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, body.outletId));
  if (!outlet) throw new AppError('NOT_FOUND');

  const merged = new Map<string, number>();
  for (const l of body.lines) merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  const rows = await db
    .select()
    .from(products)
    .where(inArray(products.id, [...merged.keys()]));
  if (rows.length !== merged.size) throw new AppError('NOT_FOUND');
  const prices = await resolveUnitPrices(
    db,
    outlet.id,
    rows.map((p) => ({ id: p.id, basePrice: p.basePrice })),
    at,
  );

  const running = await loadPromotions(db, outlet.id, at);
  let all: Promotion[] = running;
  if (body.draft) {
    await checkReferences(db, body.draft);
    all = [
      ...running,
      {
        id: 'draft',
        name: body.draft.name,
        type: body.draft.type,
        status: 'active',
        params: PARAMS_SCHEMAS[body.draft.type].parse(body.draft.params),
        startsAt: new Date(body.draft.startsAt),
        endsAt: new Date(body.draft.endsAt),
        daysOfWeek: body.draft.daysOfWeek,
        outletIds: body.draft.allOutlets ? null : body.draft.outletIds,
        eligibleProductIds:
          body.draft.eligibleProductIds.length > 0 ? body.draft.eligibleProductIds : null,
        priority: body.draft.priority,
        stacking: body.draft.stackingMode,
        maxTotalUses: body.draft.maxTotalUses,
        usesCount: 0,
        createdAt: new Date(),
      } as Promotion,
    ];
  }

  const giftIds = giftProductIdsOf(all);
  const giftProducts = await giftProductInfo(db, giftIds);
  const balances = giftIds.length
    ? await db
        .select()
        .from(stockBalances)
        .where(
          and(eq(stockBalances.outletId, outlet.id), inArray(stockBalances.productId, giftIds)),
        )
    : [];
  const giftStock: Record<string, number> = {};
  for (const id of giftIds) {
    giftStock[id] =
      (balances.find((b) => b.productId === id)?.qtyOnHand ?? 0) - (merged.get(id) ?? 0);
  }

  const result = priceCart({
    outletId: outlet.id,
    at,
    lines: rows.map((p) => ({
      productId: p.id,
      skuCode: p.skuCode,
      name: p.name,
      category: p.category,
      qty: merged.get(p.id) ?? 0,
      unitPrice: prices.get(p.id) ?? p.basePrice,
    })),
    promotions: all,
    giftStock,
    giftProducts,
  });

  return {
    running: all
      .filter((p) => p.status === 'active')
      .map((p) => ({ id: p.id, name: p.name, type: p.type })),
    lines: result.lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      subtotal: l.subtotal,
      lineDiscount: l.lineDiscount,
      basketDiscountAlloc: l.basketDiscountAlloc,
      total: l.total,
      applied: l.applied.map((a) => ({ name: a.name, amount: a.amount })),
    })),
    basket: result.basket.map((b) => ({ name: b.name, amount: b.amount })),
    gifts: result.gifts.map((g) => ({ name: g.name, qty: g.qty, promotionName: g.promotionName })),
    skipped: result.skipped.map((s) => ({ name: s.name, reason: s.reason })),
    explanations: result.explanations.map(explain),
    grossSubtotal: result.grossSubtotal,
    discountTotal: result.discountTotal,
    grandTotal: result.grandTotal,
  };
}
