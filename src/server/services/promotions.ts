import { and, asc, eq, gt, inArray, isNotNull, lte } from 'drizzle-orm';
import type { PromotionType } from '@/domain/enums';
import { PARAMS_SCHEMAS, type Promotion } from '@/domain/promo/types';
import type { PromotionDto } from '@/lib/api-schemas-sales';
import type { Db, Tx } from '../db/client';
import { products, promotionOutlets, promotionProducts, promotions } from '../db/schema';
import { getLogger } from '../logger';

/**
 * Promotions that could run at this outlet and moment, in the engine's shape. The engine applies
 * the finer rules (weekday, caps); this query only drops what can never match. A promotion whose
 * stored parameters no longer validate is skipped and logged rather than breaking every sale.
 *
 * With `lockLimited` the rows of promotions that have a use cap are locked first (in id order),
 * so two concurrent sales cannot both take the last allowed use.
 */
export async function loadPromotions(
  db: Db | Tx,
  outletId: string,
  at: Date,
  options: { lockLimited?: boolean } = {},
): Promise<Promotion[]> {
  if (options.lockLimited) {
    await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(and(eq(promotions.status, 'active'), isNotNull(promotions.maxTotalUses)))
      .orderBy(asc(promotions.id))
      .for('update');
  }
  const rows = await db
    .select()
    .from(promotions)
    .where(
      and(eq(promotions.status, 'active'), lte(promotions.startsAt, at), gt(promotions.endsAt, at)),
    )
    .orderBy(asc(promotions.priority), asc(promotions.createdAt), asc(promotions.id));
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const outletLinks = await db
    .select()
    .from(promotionOutlets)
    .where(inArray(promotionOutlets.promotionId, ids));
  const productLinks = await db
    .select()
    .from(promotionProducts)
    .where(
      and(inArray(promotionProducts.promotionId, ids), eq(promotionProducts.role, 'eligible')),
    );

  const result: Promotion[] = [];
  for (const row of rows) {
    const type = row.type as PromotionType;
    const parsed = PARAMS_SCHEMAS[type].safeParse(row.params);
    if (!parsed.success) {
      getLogger().error({ promotionId: row.id, type }, 'promotion parameters are invalid, skipped');
      continue;
    }
    const outletIds = outletLinks.filter((l) => l.promotionId === row.id).map((l) => l.outletId);
    if (!row.allOutlets && !outletIds.includes(outletId)) continue;
    const eligible = productLinks.filter((l) => l.promotionId === row.id).map((l) => l.productId);
    result.push({
      id: row.id,
      name: row.name,
      type,
      status: row.status as Promotion['status'],
      params: parsed.data,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      daysOfWeek: row.daysOfWeek,
      outletIds: row.allOutlets ? null : outletIds,
      eligibleProductIds: eligible.length > 0 ? eligible : null,
      priority: row.priority,
      stacking: row.stackingMode as Promotion['stacking'],
      maxTotalUses: row.maxTotalUses,
      usesCount: row.usesCount,
      createdAt: row.createdAt,
    } as Promotion);
  }
  return result;
}

/** Products the promotions may give away or require, for names and stock checks. */
export function giftProductIdsOf(list: readonly Promotion[]): string[] {
  const ids = new Set<string>();
  for (const promotion of list) {
    if (promotion.type === 'GIFT_WITH_PURCHASE') ids.add(promotion.params.giftProductId);
  }
  return [...ids].sort();
}

export async function giftProductInfo(
  db: Db | Tx,
  ids: readonly string[],
): Promise<Record<string, { skuCode: string; name: string }>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({ id: products.id, skuCode: products.skuCode, name: products.name })
    .from(products)
    .where(inArray(products.id, [...ids]));
  return Object.fromEntries(rows.map((r) => [r.id, { skuCode: r.skuCode, name: r.name }]));
}

export function toPromotionDto(promotion: Promotion): PromotionDto {
  return {
    id: promotion.id,
    name: promotion.name,
    type: promotion.type,
    status: promotion.status,
    params: promotion.params as Record<string, unknown>,
    startsAt: promotion.startsAt.toISOString(),
    endsAt: promotion.endsAt.toISOString(),
    daysOfWeek: promotion.daysOfWeek ? [...promotion.daysOfWeek] : null,
    outletIds: promotion.outletIds ? [...promotion.outletIds] : null,
    eligibleProductIds: promotion.eligibleProductIds ? [...promotion.eligibleProductIds] : null,
    priority: promotion.priority,
    stacking: promotion.stacking,
    maxTotalUses: promotion.maxTotalUses,
    usesCount: promotion.usesCount,
    createdAt: promotion.createdAt.toISOString(),
  };
}
