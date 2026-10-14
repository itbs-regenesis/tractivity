import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import {
  type BusinessDate,
  businessDateOf,
  firstDayOf,
  monthBounds,
  type YearMonth,
} from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { milestoneReached, paceOf } from '@/domain/targets';
import type {
  copyTargetsBody,
  SkuTargetDto,
  saveTargetsBody,
  TargetRowDto,
  TargetSummaryDto,
} from '@/lib/api-schemas-targets';
import { id as t } from '@/lib/i18n/id';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_FOREIGN_KEY_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { notifications, products, salesTargetItems, salesTargets, users } from '../db/schema';
import { notify } from './notifications';

type SaveBody = z.infer<typeof saveTargetsBody>;
type CopyBody = z.infer<typeof copyTargetsBody>;

export type Achievement = {
  gross: number;
  net: number;
  qty: number;
  orders: number;
  perSku: Map<string, { qty: number; revenue: number }>;
};

const empty = (): Achievement => ({ gross: 0, net: 0, qty: 0, orders: 0, perSku: new Map() });

/** The first business date of the month after `month`. */
function nextMonthStart(month: YearMonth): BusinessDate {
  return businessDateOf(monthBounds(month).end);
}

/**
 * What each BA has achieved in a month (4.8), from the ledger of sales and approved returns:
 *
 * - sales: completed (not voided) sales created by the BA whose business date is in the month;
 *   revenue is net after discounts (`grand_total`), gross is before discounts;
 * - returns: approved return requests whose approval time falls in the month (a return reduces
 *   the month it is approved in, not the month of the sale), credited to the BA who made the sale;
 *   each reduces revenue by its refund, and resalable units reduce the units sold (4.10);
 * - gift lines are not units sold.
 */
export async function achievementFor(
  db: Db | Tx,
  userIds: readonly string[],
  month: YearMonth,
): Promise<Map<string, Achievement>> {
  const result = new Map<string, Achievement>();
  for (const userId of userIds) result.set(userId, empty());
  if (userIds.length === 0) return result;

  const first = firstDayOf(month);
  const next = nextMonthStart(month);
  const { start, end } = monthBounds(month);
  const ids = sql.join(
    userIds.map((u) => sql`${u}::uuid`),
    sql`, `,
  );

  const orders = await db.execute<{
    user_id: string;
    gross: string;
    net: string;
    orders: string;
  }>(sql`
    select created_by as user_id,
           coalesce(sum(gross_subtotal), 0) as gross,
           coalesce(sum(grand_total), 0) as net,
           count(*) as orders
    from sales_orders
    where status = 'completed'
      and business_date >= ${first}::date and business_date < ${next}::date
      and created_by in (${ids})
    group by created_by`);
  for (const row of orders) {
    const a = result.get(row.user_id);
    if (!a) continue;
    a.gross = Number(row.gross);
    a.net = Number(row.net);
    a.orders = Number(row.orders);
  }

  const lines = await db.execute<{
    user_id: string;
    product_id: string;
    qty: string;
    revenue: string;
  }>(sql`
    select o.created_by as user_id, l.product_id,
           sum(l.qty) as qty, sum(l.line_total) as revenue
    from sales_order_lines l
    join sales_orders o on o.id = l.order_id
    where o.status = 'completed' and not l.is_gift
      and o.business_date >= ${first}::date and o.business_date < ${next}::date
      and o.created_by in (${ids})
    group by o.created_by, l.product_id`);
  for (const row of lines) {
    const a = result.get(row.user_id);
    if (!a) continue;
    a.perSku.set(row.product_id, { qty: Number(row.qty), revenue: Number(row.revenue) });
    a.qty += Number(row.qty);
  }

  const returns = await db.execute<{
    user_id: string;
    product_id: string;
    units: string;
    refund: string;
  }>(sql`
    select o.created_by as user_id, i.product_id,
           coalesce(sum(i.approved_qty) filter (where i.condition = 'resalable'), 0) as units,
           coalesce(sum(i.refund_amount), 0) as refund
    from stock_request_items i
    join stock_requests r on r.id = i.request_id
    join sales_orders o on o.id = i.order_id
    where r.type = 'return' and r.status = 'approved'
      and r.decided_at >= ${start.toISOString()}::timestamptz
      and r.decided_at < ${end.toISOString()}::timestamptz
      and o.created_by in (${ids})
    group by o.created_by, i.product_id`);
  for (const row of returns) {
    const a = result.get(row.user_id);
    if (!a) continue;
    const units = Number(row.units);
    const refund = Number(row.refund);
    a.net -= refund;
    a.qty -= units;
    const sku = a.perSku.get(row.product_id) ?? { qty: 0, revenue: 0 };
    a.perSku.set(row.product_id, { qty: sku.qty - units, revenue: sku.revenue - refund });
  }
  return result;
}

type TargetRecord = {
  revenueTarget: number;
  qtyTarget: number;
  items: Array<{
    productId: string;
    skuCode: string;
    name: string;
    qtyTarget: number;
    revenueTarget: number | null;
  }>;
} | null;

function summaryOf(
  month: YearMonth,
  today: BusinessDate,
  target: TargetRecord,
  a: Achievement,
): TargetSummaryDto {
  const revenueTarget = target?.revenueTarget ?? 0;
  const qtyTarget = target?.qtyTarget ?? 0;
  const skus: SkuTargetDto[] = (target?.items ?? []).map((item) => {
    const got = a.perSku.get(item.productId) ?? { qty: 0, revenue: 0 };
    return {
      productId: item.productId,
      skuCode: item.skuCode,
      name: item.name,
      qtyTarget: item.qtyTarget,
      revenueTarget: item.revenueTarget,
      qtyAchieved: got.qty,
      revenueAchieved: got.revenue,
      qtyRemaining: Math.max(0, item.qtyTarget - Math.max(0, got.qty)),
      pace: paceOf(item.qtyTarget, got.qty, month, today),
    };
  });
  return {
    month,
    set: target !== null,
    revenue: {
      target: revenueTarget,
      achieved: a.net,
      gross: a.gross,
      pace: paceOf(revenueTarget, a.net, month, today),
    },
    qty: {
      target: qtyTarget,
      achieved: a.qty,
      gross: a.qty,
      pace: paceOf(qtyTarget, a.qty, month, today),
    },
    orders: a.orders,
    skus,
  };
}

async function loadTargets(
  db: Db | Tx,
  userIds: readonly string[],
  month: YearMonth,
): Promise<Map<string, NonNullable<TargetRecord>>> {
  const map = new Map<string, NonNullable<TargetRecord>>();
  if (userIds.length === 0) return map;
  const headers = await db
    .select()
    .from(salesTargets)
    .where(and(eq(salesTargets.yearMonth, month), inArray(salesTargets.userId, [...userIds])));
  if (headers.length === 0) return map;
  const items = await db
    .select({
      targetId: salesTargetItems.targetId,
      productId: salesTargetItems.productId,
      qtyTarget: salesTargetItems.qtyTarget,
      revenueTarget: salesTargetItems.revenueTarget,
      skuCode: products.skuCode,
      name: products.name,
    })
    .from(salesTargetItems)
    .innerJoin(products, eq(products.id, salesTargetItems.productId))
    .where(
      inArray(
        salesTargetItems.targetId,
        headers.map((h) => h.id),
      ),
    )
    .orderBy(asc(products.sortOrder), asc(products.skuCode));
  for (const header of headers) {
    map.set(header.userId, {
      revenueTarget: header.revenueTarget,
      qtyTarget: header.qtyTarget,
      items: items
        .filter((i) => i.targetId === header.id)
        .map(({ targetId: _ignored, ...rest }) => rest),
    });
  }
  return map;
}

export async function getSummary(
  db: Db | Tx,
  userId: string,
  month: YearMonth,
  now: Date,
): Promise<TargetSummaryDto> {
  const [targets, achieved] = await Promise.all([
    loadTargets(db, [userId], month),
    achievementFor(db, [userId], month),
  ]);
  return summaryOf(
    month,
    businessDateOf(now),
    targets.get(userId) ?? null,
    achieved.get(userId) ?? empty(),
  );
}

export async function listTargets(db: Db, month: YearMonth, now: Date): Promise<TargetRowDto[]> {
  const bas = await db
    .select({ id: users.id, username: users.username, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.role, 'sales'), eq(users.isActive, true)))
    .orderBy(asc(users.fullName), asc(users.username));
  const ids = bas.map((b) => b.id);
  const [targets, achieved] = await Promise.all([
    loadTargets(db, ids, month),
    achievementFor(db, ids, month),
  ]);
  const today = businessDateOf(now);
  return bas.map((ba) => ({
    userId: ba.id,
    username: ba.username,
    fullName: ba.fullName,
    ...summaryOf(month, today, targets.get(ba.id) ?? null, achieved.get(ba.id) ?? empty()),
  }));
}

/** Writes the targets of several BAs for a month in one transaction (the bulk grid). */
export async function saveTargets(
  db: Db,
  context: RequestContext,
  body: SaveBody,
): Promise<{ month: string; saved: number }> {
  try {
    return await db.transaction(async (tx) => {
      const ids = body.rows.map((r) => r.userId);
      if (new Set(ids).size !== ids.length) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'rows', message: 'duplicate_user' }],
        });
      }
      const found = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, ids), eq(users.role, 'sales'), eq(users.isActive, true)));
      if (found.length !== ids.length) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'rows', message: 'not_an_active_ba' }],
        });
      }
      const before = await loadTargets(tx, ids, body.month as YearMonth);

      for (const row of body.rows) {
        const productIds = row.items.map((i) => i.productId);
        if (new Set(productIds).size !== productIds.length) {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'items', message: 'duplicate_product' }],
          });
        }
        const [header] = await tx
          .insert(salesTargets)
          .values({
            id: newId(),
            userId: row.userId,
            yearMonth: body.month,
            revenueTarget: row.revenueTarget,
            qtyTarget: row.qtyTarget,
          })
          .onConflictDoUpdate({
            target: [salesTargets.userId, salesTargets.yearMonth],
            set: { revenueTarget: row.revenueTarget, qtyTarget: row.qtyTarget },
          })
          .returning({ id: salesTargets.id });
        if (!header) throw new Error('target upsert returned no row');
        await tx.delete(salesTargetItems).where(eq(salesTargetItems.targetId, header.id));
        const items = row.items.filter((i) => i.qtyTarget > 0 || i.revenueTarget !== null);
        if (items.length > 0) {
          await tx.insert(salesTargetItems).values(
            items.map((i) => ({
              targetId: header.id,
              productId: i.productId,
              qtyTarget: i.qtyTarget,
              revenueTarget: i.revenueTarget,
            })),
          );
        }
        const previous = before.get(row.userId);
        await writeAudit(tx, context, {
          action: 'target.set',
          entityType: 'sales_target',
          entityId: header.id,
          before: previous
            ? {
                revenueTarget: previous.revenueTarget,
                qtyTarget: previous.qtyTarget,
                skus: previous.items.length,
              }
            : null,
          after: {
            month: body.month,
            userId: row.userId,
            revenueTarget: row.revenueTarget,
            qtyTarget: row.qtyTarget,
            skus: items.length,
          },
        });
      }
      return { month: body.month, saved: body.rows.length };
    });
  } catch (error) {
    if (pgCode(error) === PG_FOREIGN_KEY_VIOLATION) throw new AppError('NOT_FOUND');
    throw error;
  }
}

/** Copies the targets of one month to another for BAs that have none there (or all, if asked). */
export async function copyTargets(
  db: Db,
  context: RequestContext,
  body: CopyBody,
): Promise<{ copied: number; skipped: number }> {
  if (body.fromMonth === body.toMonth) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'toMonth', message: 'same_month' }],
    });
  }
  return db.transaction(async (tx) => {
    const sources = await tx
      .select()
      .from(salesTargets)
      .where(eq(salesTargets.yearMonth, body.fromMonth));
    const active = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'sales'), eq(users.isActive, true)));
    const activeIds = new Set(active.map((u) => u.id));
    const existing = await tx
      .select({ id: salesTargets.id, userId: salesTargets.userId })
      .from(salesTargets)
      .where(eq(salesTargets.yearMonth, body.toMonth));
    const existingByUser = new Map(existing.map((e) => [e.userId, e.id]));

    let copied = 0;
    let skipped = 0;
    for (const source of sources) {
      if (!activeIds.has(source.userId)) continue;
      const already = existingByUser.get(source.userId);
      if (already && !body.overwrite) {
        skipped += 1;
        continue;
      }
      const sourceItems = await tx
        .select()
        .from(salesTargetItems)
        .where(eq(salesTargetItems.targetId, source.id));
      let targetId = already;
      if (targetId) {
        await tx
          .update(salesTargets)
          .set({ revenueTarget: source.revenueTarget, qtyTarget: source.qtyTarget })
          .where(eq(salesTargets.id, targetId));
        await tx.delete(salesTargetItems).where(eq(salesTargetItems.targetId, targetId));
      } else {
        targetId = newId();
        await tx.insert(salesTargets).values({
          id: targetId,
          userId: source.userId,
          yearMonth: body.toMonth,
          revenueTarget: source.revenueTarget,
          qtyTarget: source.qtyTarget,
        });
      }
      if (sourceItems.length > 0) {
        await tx.insert(salesTargetItems).values(
          sourceItems.map((item) => ({
            targetId: targetId as string,
            productId: item.productId,
            qtyTarget: item.qtyTarget,
            revenueTarget: item.revenueTarget,
          })),
        );
      }
      copied += 1;
    }
    await writeAudit(tx, context, {
      action: 'target.copy',
      entityType: 'sales_target',
      entityId: null,
      after: { from: body.fromMonth, to: body.toMonth, copied, skipped, overwrite: body.overwrite },
    });
    return { copied, skipped };
  });
}

/**
 * Raises a notification when a BA's net revenue first reaches 50, 80 or 100 percent of the month
 * target (spec 9.4). Only the highest milestone not announced yet is sent, so a big sale that
 * jumps over two thresholds produces one message. Runs inside the sale transaction.
 */
export async function notifyMilestone(
  tx: Tx,
  userId: string,
  month: YearMonth,
  now: Date,
): Promise<void> {
  const [header] = await tx
    .select()
    .from(salesTargets)
    .where(and(eq(salesTargets.userId, userId), eq(salesTargets.yearMonth, month)));
  if (!header || header.revenueTarget <= 0) return;

  const achieved = (await achievementFor(tx, [userId], month)).get(userId) ?? empty();
  const pace = paceOf(header.revenueTarget, achieved.net, month, businessDateOf(now));
  const reached = milestoneReached(pace.attainmentBps);
  if (reached === null) return;

  const [last] = await tx
    .select({
      threshold: sql<number>`coalesce(max((${notifications.data}->>'threshold')::int), 0)`,
    })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.type, 'target.milestone'),
        sql`${notifications.data}->>'month' = ${month}`,
      ),
    );
  if (reached <= Number(last?.threshold ?? 0)) return;

  const text = reached >= 100 ? t.notify.milestoneDone : t.notify.milestone;
  await notify(tx, [userId], {
    type: 'target.milestone',
    title: text.title.replace('{pct}', String(reached)),
    body: text.body.replace('{pct}', String(reached)),
    data: { month, threshold: reached },
  });
}
