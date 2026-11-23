import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core';
import { addDays, businessDateOf } from '@/domain/dates';
import type { UserRole } from '@/domain/enums';
import { WORK_SHIFTS } from '@/domain/work-shift';
import type { ActivityDto, ActivityListDto } from '@/lib/api-schemas-store';
import { fill } from '@/lib/i18n/fill';
import { idAdmin } from '@/lib/i18n/id-admin';
import type { Db } from '../db/client';
import {
  baRegions,
  nonWorkingDays,
  outlets,
  regions,
  saleItems,
  sales,
  scorecards,
  shifts,
  stockCounts,
  stockVisits,
  trafficReports,
  users,
} from '../db/schema';

/*
 * The activity feed: what DA and supervisors recorded, newest first, read straight from the
 * records (D130). Nothing is stored for the feed itself, so it can never disagree with the data.
 * Each kind is read with the same cut off, merged, sorted and trimmed to the page size.
 */

const KINDS = [
  'SHIFT_OPENED',
  'SHIFT_CLOSED',
  'SALE',
  'TRAFFIC',
  'STOCK_VISIT',
  'SCORECARD',
  'DAY_OFF',
] as const;
type Kind = (typeof KINDS)[number];

/** Only this much history is read for the feed; older records are in the pages of their own. */
const FEED_DAYS = 14;

export type ActivityFilters = {
  kind?: Kind | undefined;
  outletId?: string | undefined;
  regionId?: string | undefined;
  limit: number;
};

const text = idAdmin.activity.summary;
const shiftLabel = (key: string | null) =>
  key && key in WORK_SHIFTS ? WORK_SHIFTS[key as keyof typeof WORK_SHIFTS].label : null;

export async function listActivity(
  db: Db,
  now: Date,
  filters: ActivityFilters,
): Promise<ActivityListDto> {
  const since = new Date(now.getTime() - FEED_DAYS * 86_400_000);
  const take = Math.min(filters.limit, 200);
  const want = (kind: Kind) => !filters.kind || filters.kind === kind;
  const where = (outletCol: AnyPgColumn) =>
    filters.outletId ? eq(outletCol, filters.outletId) : undefined;
  const items: ActivityDto[] = [];

  const outletIdsOfRegion =
    filters.regionId !== undefined
      ? (
          await db
            .select({ id: outlets.id })
            .from(outlets)
            .where(eq(outlets.regionId, filters.regionId))
        ).map((o) => o.id)
      : null;
  if (outletIdsOfRegion && outletIdsOfRegion.length === 0) {
    return { generatedAt: now.toISOString(), items: [] };
  }
  const inRegion = (outletCol: AnyPgColumn) =>
    outletIdsOfRegion ? inArray(outletCol, outletIdsOfRegion) : undefined;

  if (want('SHIFT_OPENED') || want('SHIFT_CLOSED')) {
    const rows = await db
      .select({
        id: shifts.id,
        openedAt: shifts.openedAt,
        closedAt: shifts.closedAt,
        workShift: shifts.workShift,
        outletId: shifts.outletId,
        outletName: outlets.name,
        baName: users.fullName,
        role: users.role,
        products: sql<number>`(select count(*) from ${stockCounts} where ${stockCounts.shiftId} = ${shifts.id} and ${stockCounts.kind} = 'BUKA')::int`,
        units: sql<number>`coalesce((select sum(si.qty) from ${sales} s join ${saleItems} si on si.sale_id = s.id where s.shift_id = ${shifts.id} and s.voided_at is null), 0)::int`,
        transactions: sql<number>`(select count(*) from ${sales} s where s.shift_id = ${shifts.id} and s.voided_at is null)::int`,
      })
      .from(shifts)
      .innerJoin(users, eq(users.id, shifts.baId))
      .innerJoin(outlets, eq(outlets.id, shifts.outletId))
      .where(and(gte(shifts.openedAt, since), where(shifts.outletId), inRegion(shifts.outletId)))
      .orderBy(desc(shifts.openedAt))
      .limit(take);
    for (const row of rows) {
      const label = shiftLabel(row.workShift);
      if (want('SHIFT_OPENED')) {
        items.push({
          kind: 'SHIFT_OPENED',
          at: row.openedAt.toISOString(),
          actorName: row.baName,
          actorRole: row.role as UserRole,
          outletId: row.outletId,
          outletName: row.outletName,
          summary: label
            ? fill(text.SHIFT_OPENED ?? '', { shift: label, products: row.products })
            : fill(text.SHIFT_OPENED_NOSHIFT ?? '', { products: row.products }),
          href: `/dasbor/penjualan?outletId=${row.outletId}`,
        });
      }
      if (want('SHIFT_CLOSED') && row.closedAt && row.closedAt >= since) {
        items.push({
          kind: 'SHIFT_CLOSED',
          at: row.closedAt.toISOString(),
          actorName: row.baName,
          actorRole: row.role as UserRole,
          outletId: row.outletId,
          outletName: row.outletName,
          summary: fill(text.SHIFT_CLOSED ?? '', {
            units: row.units,
            transactions: row.transactions,
          }),
          href: `/dasbor/penjualan?outletId=${row.outletId}`,
        });
      }
    }
  }

  if (want('SALE')) {
    const rows = await db
      .select({
        at: sales.serverTime,
        outletId: sales.outletId,
        outletName: outlets.name,
        baName: users.fullName,
        role: users.role,
        units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
        lines: sql<number>`count(${saleItems.productId})::int`,
      })
      .from(sales)
      .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
      .innerJoin(users, eq(users.id, sales.baId))
      .innerJoin(outlets, eq(outlets.id, sales.outletId))
      .where(
        and(
          isNull(sales.voidedAt),
          gte(sales.serverTime, since),
          where(sales.outletId),
          inRegion(sales.outletId),
        ),
      )
      .groupBy(sales.id, sales.serverTime, sales.outletId, outlets.name, users.fullName, users.role)
      .orderBy(desc(sales.serverTime))
      .limit(take);
    for (const row of rows) {
      items.push({
        kind: 'SALE',
        at: row.at.toISOString(),
        actorName: row.baName,
        actorRole: row.role as UserRole,
        outletId: row.outletId,
        outletName: row.outletName,
        summary: fill(text.SALE ?? '', { units: row.units, items: row.lines }),
        href: `/dasbor/penjualan?outletId=${row.outletId}`,
      });
    }
  }

  if (want('TRAFFIC')) {
    const by = alias(users, 'recorder');
    const rows = await db
      .select({
        at: trafficReports.recordedAt,
        outletId: trafficReports.outletId,
        outletName: outlets.name,
        by: by.fullName,
        role: by.role,
        visitors: trafficReports.visitors,
        approached: trafficReports.approached,
      })
      .from(trafficReports)
      .innerJoin(by, eq(by.id, trafficReports.recordedBy))
      .innerJoin(outlets, eq(outlets.id, trafficReports.outletId))
      .where(
        and(
          gte(trafficReports.recordedAt, since),
          where(trafficReports.outletId),
          inRegion(trafficReports.outletId),
        ),
      )
      .orderBy(desc(trafficReports.recordedAt))
      .limit(take);
    for (const row of rows) {
      items.push({
        kind: 'TRAFFIC',
        at: row.at.toISOString(),
        actorName: row.by,
        actorRole: row.role as UserRole,
        outletId: row.outletId,
        outletName: row.outletName,
        summary: fill(text.TRAFFIC ?? '', { visitors: row.visitors, approached: row.approached }),
        href: '/dasbor/traffic',
      });
    }
  }

  if (want('STOCK_VISIT')) {
    const rows = await db
      .select({
        id: stockVisits.id,
        at: stockVisits.recordedAt,
        outletId: stockVisits.outletId,
        outletName: outlets.name,
        by: users.fullName,
        role: users.role,
        items: stockVisits.itemCount,
        low: stockVisits.lowCount,
      })
      .from(stockVisits)
      .innerJoin(users, eq(users.id, stockVisits.visitedBy))
      .innerJoin(outlets, eq(outlets.id, stockVisits.outletId))
      .where(
        and(
          gte(stockVisits.recordedAt, since),
          where(stockVisits.outletId),
          inRegion(stockVisits.outletId),
        ),
      )
      .orderBy(desc(stockVisits.recordedAt))
      .limit(take);
    for (const row of rows) {
      items.push({
        kind: 'STOCK_VISIT',
        at: row.at.toISOString(),
        actorName: row.by,
        actorRole: row.role as UserRole,
        outletId: row.outletId,
        outletName: row.outletName,
        summary: fill(text.STOCK_VISIT ?? '', { items: row.items, low: row.low }),
        href: '/dasbor/stok-toko',
      });
    }
  }

  if (want('SCORECARD')) {
    const rows = await db
      .select({
        id: scorecards.id,
        at: scorecards.recordedAt,
        outletId: scorecards.outletId,
        outletName: outlets.name,
        by: users.fullName,
        role: users.role,
        yes: scorecards.yesCount,
        total: scorecards.yesTotal,
      })
      .from(scorecards)
      .innerJoin(users, eq(users.id, scorecards.visitedBy))
      .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
      .where(
        and(
          gte(scorecards.recordedAt, since),
          where(scorecards.outletId),
          inRegion(scorecards.outletId),
        ),
      )
      .orderBy(desc(scorecards.recordedAt))
      .limit(take);
    for (const row of rows) {
      items.push({
        kind: 'SCORECARD',
        at: row.at.toISOString(),
        actorName: row.by,
        actorRole: row.role as UserRole,
        outletId: row.outletId,
        outletName: row.outletName,
        summary:
          row.total > 0
            ? fill(text.SCORECARD ?? '', { score: `${Math.round((row.yes / row.total) * 100)}%` })
            : (text.SCORECARD_NOSCORE ?? ''),
        href: `/dasbor/scorecard/${row.id}`,
      });
    }
  }

  // days off (R7): "Libur" is a fact about a DA and a date, so it shows with no store; a filter by
  // store has nothing to say about it. A day off in the future is not an event yet.
  if (want('DAY_OFF') && !filters.outletId) {
    const todayDate = businessDateOf(now);
    const rows = await db
      .select({
        date: nonWorkingDays.businessDate,
        reason: nonWorkingDays.reason,
        baName: users.fullName,
        role: users.role,
        regionName: regions.name,
      })
      .from(nonWorkingDays)
      .innerJoin(users, eq(users.id, nonWorkingDays.baId))
      .leftJoin(baRegions, eq(baRegions.baId, nonWorkingDays.baId))
      .leftJoin(regions, eq(regions.id, baRegions.regionId))
      .where(
        and(
          gte(nonWorkingDays.businessDate, addDays(todayDate, -FEED_DAYS)),
          lte(nonWorkingDays.businessDate, todayDate),
          filters.regionId ? eq(baRegions.regionId, filters.regionId) : undefined,
        ),
      )
      .orderBy(desc(nonWorkingDays.businessDate))
      .limit(take);
    for (const row of rows) {
      items.push({
        kind: 'DAY_OFF',
        // the start of that business day in Jakarta
        at: new Date(`${row.date}T00:00:00+07:00`).toISOString(),
        actorName: row.baName,
        actorRole: row.role as UserRole,
        outletId: null,
        outletName: row.regionName ?? '-',
        summary: fill(text.DAY_OFF ?? '', { reason: row.reason }),
        href: '/dasbor/hari-libur',
      });
    }
  }

  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { generatedAt: now.toISOString(), items: items.slice(0, take) };
}
