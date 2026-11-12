import { and, desc, eq, gte, inArray, max, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { resolveOccurredAt } from '@/domain/shift';
import type {
  MovementBody,
  MovementDto,
  MovementListDto,
  ScorecardTrendDto,
  VisitPlanDto,
  VisitStoreDto,
} from '@/lib/api-schemas-ops';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import {
  outlets,
  products,
  regions,
  scorecards,
  stockMovements,
  stockVisits,
  users,
} from '../db/schema';
import { getClassificationConfig } from './classification';
import { getStoreStockList } from './store-stock';
import type { Actor } from './users';

/*
 * The supervisor's working tools (D139 to D141): record deliveries and transfers so the live stock
 * stops drifting, see which stores need a visit, and follow the scorecard score over the months.
 */

const DAY_MS = 86_400_000;
/** A shelf count older than this, or a scorecard older than the next number, asks for a visit. */
export const STOCK_VISIT_DAYS = 14;
export const SCORECARD_DAYS = 30;

const fromStore = alias(outlets, 'from_store');
const toStore = alias(outlets, 'to_store');
const recorder = alias(users, 'recorder');

function toDto(row: {
  m: typeof stockMovements.$inferSelect;
  fromName: string | null;
  toName: string;
  productName: string;
  by: string;
}): MovementDto {
  return {
    id: row.m.id,
    kind: row.m.kind as MovementDto['kind'],
    fromOutletId: row.m.fromOutletId,
    fromOutletName: row.fromName,
    toOutletId: row.m.toOutletId,
    toOutletName: row.toName,
    productId: row.m.productId,
    productName: row.productName,
    qty: row.m.qty,
    note: row.m.note,
    recordedByName: row.by,
    occurredAt: row.m.occurredAt.toISOString(),
    recordedAt: row.m.recordedAt.toISOString(),
  };
}

const movementSelect = (db: Db) =>
  db
    .select({
      m: stockMovements,
      fromName: fromStore.name,
      toName: toStore.name,
      productName: products.name,
      by: recorder.fullName,
    })
    .from(stockMovements)
    .leftJoin(fromStore, eq(fromStore.id, stockMovements.fromOutletId))
    .innerJoin(toStore, eq(toStore.id, stockMovements.toOutletId))
    .innerJoin(products, eq(products.id, stockMovements.productId))
    .innerJoin(recorder, eq(recorder.id, stockMovements.recordedBy));

/**
 * Records goods that came into a store, or units moved between two stores: one row per product,
 * all in one transaction, idempotent on the client id. It changes no count; the live stock adds and
 * takes the units after the last count. Staff only.
 */
export async function createMovement(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: MovementBody,
  now: Date,
): Promise<MovementListDto> {
  const existing = await movementSelect(db).where(eq(stockMovements.clientUuid, input.clientUuid));
  if (existing.length > 0) {
    if (existing.some((r) => r.m.recordedBy !== actor.id)) {
      throw new AppError('CONFLICT', { field: 'clientUuid' });
    }
    return { items: existing.map(toDto) };
  }

  const ids = [input.toOutletId, ...(input.fromOutletId ? [input.fromOutletId] : [])];
  const stores = await db
    .select({ id: outlets.id, isActive: outlets.isActive, isDummy: outlets.isDummy })
    .from(outlets)
    .where(inArray(outlets.id, ids));
  const to = stores.find((s) => s.id === input.toOutletId);
  if (!to || (input.fromOutletId && !stores.some((s) => s.id === input.fromOutletId))) {
    throw new AppError('NOT_FOUND');
  }
  const productIds = input.items.map((i) => i.productId);
  if (new Set(productIds).size !== productIds.length) {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'items', message: 'duplicate' }] });
  }
  const active = await db
    .select({ id: products.id })
    .from(products)
    .where(and(inArray(products.id, productIds), eq(products.isActive, true)));
  if (active.length !== productIds.length) throw new AppError('PRODUCT_INACTIVE');

  const { occurredAt } = resolveOccurredAt(
    input.clientTime ? new Date(input.clientTime) : null,
    now,
  );
  const businessDate = businessDateOf(occurredAt);
  const rows = input.items.map((line) => ({
    id: newId(),
    clientUuid: input.clientUuid,
    kind: input.kind,
    fromOutletId: input.fromOutletId ?? null,
    toOutletId: input.toOutletId,
    productId: line.productId,
    qty: line.qty,
    note: input.note || null,
    businessDate,
    occurredAt,
    recordedAt: now,
    recordedBy: actor.id,
    isDummy: to.isDummy,
  }));
  await db.transaction(async (tx) => {
    await tx.insert(stockMovements).values(rows);
    await writeAudit(tx, context, {
      action: input.kind === 'DELIVERY' ? 'stock.delivery_recorded' : 'stock.transfer_recorded',
      entityType: 'stock_movement',
      entityId: input.clientUuid,
      after: {
        from: input.fromOutletId ?? null,
        to: input.toOutletId,
        lines: input.items.length,
        units: input.items.reduce((sum, i) => sum + i.qty, 0),
      },
    });
  });
  return {
    items: (await movementSelect(db).where(eq(stockMovements.clientUuid, input.clientUuid))).map(
      toDto,
    ),
  };
}

export async function listMovements(
  db: Db,
  options: { outletId?: string | undefined; limit: number },
): Promise<MovementListDto> {
  const rows = await movementSelect(db)
    .where(
      options.outletId
        ? sql`(${stockMovements.toOutletId} = ${options.outletId} or ${stockMovements.fromOutletId} = ${options.outletId})`
        : undefined,
    )
    .orderBy(desc(stockMovements.occurredAt), desc(stockMovements.id))
    .limit(options.limit);
  return { items: rows.map(toDto) };
}

const daysSince = (at: Date | null, now: Date) =>
  at ? Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS)) : null;

/**
 * Every active store with when it was last counted and last scored, what is out of stock, and the
 * alerts that follow (D140): a product is out, no shelf count for two weeks, no scorecard for a
 * month. Stores with the most alerts come first, then the higher classes.
 */
export async function getVisitPlan(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined } = {},
): Promise<VisitPlanDto> {
  const stock = await getStoreStockList(db, now, { regionId: options.regionId });
  const [visits, cards, config] = await Promise.all([
    db
      .select({ outletId: stockVisits.outletId, at: max(stockVisits.recordedAt) })
      .from(stockVisits)
      .groupBy(stockVisits.outletId),
    db
      .selectDistinctOn([scorecards.outletId], {
        outletId: scorecards.outletId,
        at: scorecards.recordedAt,
        yes: scorecards.yesCount,
        total: scorecards.yesTotal,
      })
      .from(scorecards)
      .orderBy(scorecards.outletId, desc(scorecards.recordedAt)),
    getClassificationConfig(db),
  ]);
  const visitAt = new Map(visits.map((v) => [v.outletId, v.at]));
  const cardOf = new Map(cards.map((c) => [c.outletId, c]));
  const rank = new Map(config.classes.map((c) => [c.code, c.rank]));

  const stores: VisitStoreDto[] = stock.stores.map((s) => {
    const lastVisit = visitAt.get(s.outletId) ?? null;
    const card = cardOf.get(s.outletId);
    const sinceVisit = daysSince(lastVisit, now);
    const sinceCard = daysSince(card?.at ?? null, now);
    const alerts: VisitStoreDto['alerts'] = [];
    if (s.outCount > 0) alerts.push('OUT_OF_STOCK');
    if (sinceVisit === null || sinceVisit > STOCK_VISIT_DAYS) alerts.push('NO_STOCK_VISIT');
    if (sinceCard === null || sinceCard > SCORECARD_DAYS) alerts.push('NO_SCORECARD');
    return {
      outletId: s.outletId,
      outletName: s.outletName,
      regionName: s.regionName,
      classCode: s.classCode,
      outCount: s.outCount,
      lowCount: s.lowCount,
      lastStockVisitAt: lastVisit ? lastVisit.toISOString() : null,
      lastScorecardAt: card ? card.at.toISOString() : null,
      lastScorePercent:
        card && card.total > 0 ? Math.round((card.yes / card.total) * 1000) / 10 : null,
      daysSinceStockVisit: sinceVisit,
      daysSinceScorecard: sinceCard,
      alerts,
    };
  });
  stores.sort(
    (a, b) =>
      b.alerts.length - a.alerts.length ||
      (rank.get(b.classCode ?? '') ?? -1) - (rank.get(a.classCode ?? '') ?? -1) ||
      a.outletName.localeCompare(b.outletName),
  );
  return {
    generatedAt: now.toISOString(),
    stockVisitDays: STOCK_VISIT_DAYS,
    scorecardDays: SCORECARD_DAYS,
    stores,
  };
}

/** The average scorecard score per month, over all stores, a region or one store. */
export async function scorecardTrend(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined; outletId?: string | undefined; months: number },
): Promise<ScorecardTrendDto> {
  const since = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (options.months - 1), 1),
  );
  const rows = await db
    .select({
      month: sql<string>`to_char(${scorecards.businessDate}, 'YYYY-MM')`,
      cards: sql<number>`count(*)::int`,
      stores: sql<number>`count(distinct ${scorecards.outletId})::int`,
      yes: sql<number>`sum(${scorecards.yesCount})::int`,
      total: sql<number>`sum(${scorecards.yesTotal})::int`,
    })
    .from(scorecards)
    .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(
      and(
        gte(scorecards.recordedAt, since),
        options.outletId ? eq(scorecards.outletId, options.outletId) : undefined,
        options.regionId ? eq(outlets.regionId, options.regionId) : undefined,
      ),
    )
    .groupBy(sql`to_char(${scorecards.businessDate}, 'YYYY-MM')`)
    .orderBy(sql`to_char(${scorecards.businessDate}, 'YYYY-MM')`);
  return {
    points: rows.map((r) => ({
      month: r.month,
      cards: r.cards,
      stores: r.stores,
      averagePercent: r.total > 0 ? Math.round((r.yes / r.total) * 1000) / 10 : null,
    })),
  };
}
