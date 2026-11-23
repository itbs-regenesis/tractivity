import { and, asc, desc, eq, gte, isNull, lte, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { competitorTagText } from '@/domain/competitor';
import { type BusinessDate, JAKARTA_OFFSET_MS, startOfBusinessDate } from '@/domain/dates';
import type { WorkShiftKey } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { isLowStock } from '@/domain/field';
import { workShiftText } from '@/domain/work-shift';
import { idExport } from '@/lib/i18n/id-export';
import type { Db } from '../db/client';
import {
  auditLog,
  kpiDefinitions,
  outlets,
  products,
  regions,
  saleCustomers,
  sales,
  shifts,
  stockCounts,
  stockVisitItems,
  stockVisits,
  targets,
  trafficReports,
  users,
} from '../db/schema';
import type { Cell, Table } from './exports';

const h = idExport.h;

/** Most rows one sheet may hold. A year of this team's data is far below it. */
export const MAX_EXPORT_ROWS = 100_000;

/** An instant as Jakarta wall clock text, "2026-11-06 14:32:10". Empty when there is none. */
export function wib(date: Date | null | undefined): string | null {
  if (!date) return null;
  return new Date(date.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');
}

const yesNo = (value: boolean): string => (value ? h.yes : h.no);

type Range = { from: string; to: string };
type Scope = {
  regionId?: string | undefined;
  outletId?: string | undefined;
  baId?: string | undefined;
};

function tooMany(count: number): void {
  if (count > MAX_EXPORT_ROWS) {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'range', message: 'too_large' }] });
  }
}

export async function trafficTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const baUser = alias(users, 'ba_user');
  const recorder = alias(users, 'recorder');
  const conditions: SQL[] = [
    gte(trafficReports.businessDate, range.from),
    lte(trafficReports.businessDate, range.to),
  ];
  if (scope.baId) conditions.push(eq(trafficReports.baId, scope.baId));
  if (scope.outletId) conditions.push(eq(trafficReports.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      r: trafficReports,
      baName: baUser.fullName,
      outletName: outlets.name,
      regionName: regions.name,
      by: recorder.fullName,
      newest: sql<boolean>`${trafficReports.revision} = (select max(t2.revision) from traffic_reports t2 where t2.shift_id = ${trafficReports.shiftId})`,
      uriageTx: sql<number>`(select count(*)::int from sales s where s.shift_id = ${trafficReports.shiftId} and s.voided_at is null)`,
    })
    .from(trafficReports)
    .innerJoin(baUser, eq(baUser.id, trafficReports.baId))
    .innerJoin(outlets, eq(outlets.id, trafficReports.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(recorder, eq(recorder.id, trafficReports.recordedBy))
    .where(and(...conditions))
    .orderBy(desc(trafficReports.businessDate), asc(baUser.fullName), desc(trafficReports.revision))
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  return {
    name: idExport.names.traffic,
    headers: [
      h.date,
      h.ba,
      h.outlet,
      h.region,
      h.revision,
      h.newest,
      h.visitors,
      h.approached,
      h.browsing,
      h.storeTx,
      h.uriageTx,
      h.note,
      h.stockOutNote,
      h.competitorActivity,
      h.competitorTags,
      h.captured,
      h.recorded,
      h.recordedBy,
      h.late,
    ],
    rows: rows.map((x) => [
      x.r.businessDate,
      x.baName,
      x.outletName,
      x.regionName,
      x.r.revision,
      yesNo(x.newest),
      x.r.visitors,
      x.r.approached,
      x.r.browsing,
      x.r.storeUriageTransactions,
      x.uriageTx,
      x.r.note,
      x.r.stockOutNote,
      x.r.competitorActivity,
      x.r.competitorTags.map(competitorTagText).join('; ') || null,
      wib(x.r.capturedAt),
      wib(x.r.recordedAt),
      x.by,
      yesNo(x.r.late),
    ]),
  };
}

export async function stockVisitsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const visitor = alias(users, 'visitor');
  const conditions: SQL[] = [
    gte(stockVisits.businessDate, range.from),
    lte(stockVisits.businessDate, range.to),
  ];
  if (scope.outletId) conditions.push(eq(stockVisits.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      v: stockVisits,
      qty: stockVisitItems.qty,
      productName: products.name,
      range: products.range,
      outletName: outlets.name,
      regionName: regions.name,
      by: visitor.fullName,
    })
    .from(stockVisitItems)
    .innerJoin(stockVisits, eq(stockVisits.id, stockVisitItems.visitId))
    .innerJoin(products, eq(products.id, stockVisitItems.productId))
    .innerJoin(outlets, eq(outlets.id, stockVisits.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(visitor, eq(visitor.id, stockVisits.visitedBy))
    .where(and(...conditions))
    .orderBy(desc(stockVisits.recordedAt), desc(stockVisits.id), asc(products.sortOrder))
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  return {
    name: idExport.names.stockVisits,
    headers: [
      h.date,
      h.outlet,
      h.region,
      h.product,
      h.range,
      h.qty,
      h.low,
      h.lowLevel,
      h.restock,
      h.note,
      h.visitedBy,
      h.captured,
      h.recorded,
      h.late,
    ],
    rows: rows.map((x) => [
      x.v.businessDate,
      x.outletName,
      x.regionName,
      x.productName,
      x.range,
      x.qty,
      yesNo(isLowStock(x.qty, x.v.lowLevel)),
      x.v.lowLevel,
      yesNo(x.v.restockAdvised),
      x.v.note,
      x.by,
      wib(x.v.capturedAt),
      wib(x.v.recordedAt),
      yesNo(x.v.late),
    ]),
  };
}

export async function shiftsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const baUser = alias(users, 'ba_user');
  const conditions: SQL[] = [
    gte(shifts.businessDate, range.from),
    lte(shifts.businessDate, range.to),
  ];
  if (scope.baId) conditions.push(eq(shifts.baId, scope.baId));
  if (scope.outletId) conditions.push(eq(shifts.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      s: shifts,
      baName: baUser.fullName,
      outletName: outlets.name,
      regionName: regions.name,
      units: sql<number>`coalesce((select sum(si.qty) from sale_items si join sales sa on sa.id = si.sale_id where sa.shift_id = ${shifts.id} and sa.voided_at is null), 0)::int`,
      tx: sql<number>`(select count(*) from sales sa where sa.shift_id = ${shifts.id} and sa.voided_at is null)::int`,
    })
    .from(shifts)
    .innerJoin(baUser, eq(baUser.id, shifts.baId))
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(...conditions))
    .orderBy(desc(shifts.businessDate), asc(baUser.fullName))
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  return {
    name: idExport.names.shifts,
    headers: [
      h.date,
      h.ba,
      h.outlet,
      h.region,
      h.workShift,
      h.status,
      h.opened,
      h.closed,
      h.units,
      h.transactions,
    ],
    rows: rows.map((x) => [
      x.s.businessDate,
      x.baName,
      x.outletName,
      x.regionName,
      workShiftText(x.s.workShift as WorkShiftKey | null),
      x.s.status,
      wib(x.s.openedAt),
      wib(x.s.closedAt),
      x.units,
      x.tx,
    ]),
  };
}

export async function dailyStockTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const baUser = alias(users, 'ba_user');
  const conditions: SQL[] = [
    gte(shifts.businessDate, range.from),
    lte(shifts.businessDate, range.to),
  ];
  if (scope.baId) conditions.push(eq(shifts.baId, scope.baId));
  if (scope.outletId) conditions.push(eq(shifts.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      date: shifts.businessDate,
      baName: baUser.fullName,
      outletName: outlets.name,
      workShift: shifts.workShift,
      kind: stockCounts.kind,
      productName: products.name,
      range: products.range,
      qty: stockCounts.qty,
      updatedAt: stockCounts.updatedAt,
    })
    .from(stockCounts)
    .innerJoin(shifts, eq(shifts.id, stockCounts.shiftId))
    .innerJoin(baUser, eq(baUser.id, shifts.baId))
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .innerJoin(products, eq(products.id, stockCounts.productId))
    .where(and(...conditions))
    .orderBy(
      desc(shifts.businessDate),
      asc(baUser.fullName),
      asc(stockCounts.kind),
      asc(products.sortOrder),
    )
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  return {
    name: idExport.names.dailyStock,
    headers: [h.date, h.ba, h.outlet, h.workShift, h.kind, h.product, h.range, h.qty, h.updated],
    rows: rows.map((x) => [
      x.date,
      x.baName,
      x.outletName,
      workShiftText(x.workShift as WorkShiftKey | null),
      x.kind,
      x.productName,
      x.range,
      x.qty,
      wib(x.updatedAt),
    ]),
  };
}

/** One row per sale with its customer. Manager only: it carries names and phone numbers. */
export async function customersTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const baUser = alias(users, 'ba_user');
  const conditions: SQL[] = [
    gte(sales.businessDate, range.from),
    lte(sales.businessDate, range.to),
  ];
  if (scope.baId) conditions.push(eq(sales.baId, scope.baId));
  if (scope.outletId) conditions.push(eq(sales.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      s: sales,
      baName: baUser.fullName,
      outletName: outlets.name,
      regionName: regions.name,
      declined: saleCustomers.declined,
      name: saleCustomers.name,
      phone: saleCustomers.phone,
      hasCustomer: saleCustomers.saleId,
      items: sql<string>`(select string_agg(si.qty || ' x ' || p.name, '; ' order by p.sort_order) from sale_items si join products p on p.id = si.product_id where si.sale_id = ${sales.id})`,
      units: sql<number>`coalesce((select sum(si.qty) from sale_items si where si.sale_id = ${sales.id}), 0)::int`,
    })
    .from(sales)
    .innerJoin(baUser, eq(baUser.id, sales.baId))
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .leftJoin(saleCustomers, eq(saleCustomers.saleId, sales.id))
    .where(and(...conditions))
    .orderBy(desc(sales.serverTime), desc(sales.id))
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  return {
    name: idExport.names.customers,
    headers: [
      h.date,
      h.captured,
      h.recorded,
      h.ba,
      h.outlet,
      h.region,
      h.customerStatus,
      h.customerName,
      h.customerPhone,
      h.items,
      h.units,
      h.saleStatus,
      h.voidReason,
    ],
    rows: rows.map((x) => [
      x.s.businessDate,
      wib(x.s.clientTime),
      wib(x.s.serverTime),
      x.baName,
      x.outletName,
      x.regionName,
      !x.hasCustomer ? h.customerNone : x.declined ? h.customerDeclined : h.customerRecorded,
      x.name,
      x.phone,
      x.items,
      x.units,
      x.s.voidedAt ? h.statusVoid : h.statusActive,
      x.s.voidReason,
    ]),
  };
}

export async function usersTable(db: Db): Promise<Table> {
  const rows = await db
    .select({
      u: {
        username: users.username,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        role: users.role,
        isActive: users.isActive,
        totpEnabledAt: users.totpEnabledAt,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      },
      regionName: sql<
        string | null
      >`(select r.name from ba_regions br join regions r on r.id = br.region_id where br.ba_id = ${users.id})`,
    })
    .from(users)
    .orderBy(asc(users.role), asc(users.fullName));
  return {
    name: idExport.names.users,
    headers: [
      h.username,
      h.fullName,
      h.email,
      h.phone,
      h.role,
      h.region,
      h.active,
      h.twoFactor,
      h.lastLogin,
      h.createdAt,
    ],
    rows: rows.map((x) => [
      x.u.username,
      x.u.fullName,
      x.u.email,
      x.u.phone,
      x.u.role,
      x.regionName,
      yesNo(x.u.isActive),
      yesNo(x.u.totpEnabledAt !== null),
      wib(x.u.lastLoginAt),
      wib(x.u.createdAt),
    ]),
  };
}

export async function outletsTable(db: Db): Promise<Table> {
  const rows = await db
    .select({ o: outlets, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .orderBy(asc(regions.name), asc(outlets.name));
  return {
    name: idExport.names.outlets,
    headers: [h.outlet, h.guardianName, h.city, h.region, h.opensAt, h.closesAt, h.active],
    rows: rows.map((x) => [
      x.o.name,
      x.o.guardianName,
      x.o.city,
      x.regionName,
      x.o.opensAt,
      x.o.closesAt,
      yesNo(x.o.isActive),
    ]),
  };
}

export async function productsTable(db: Db): Promise<Table> {
  const rows = await db
    .select()
    .from(products)
    .orderBy(asc(products.sortOrder), asc(products.name));
  return {
    name: idExport.names.products,
    headers: [h.product, h.guardianName, h.range, h.channel, h.rrp, h.active, h.sort],
    rows: rows.map((p) => [
      p.name,
      p.guardianName,
      p.range,
      p.channel,
      p.rrpIdr,
      yesNo(p.isActive),
      p.sortOrder,
    ]),
  };
}

export async function kpisTable(db: Db): Promise<Table> {
  const creator = alias(users, 'creator');
  const rows = await db
    .select({ k: kpiDefinitions, productName: products.name, by: creator.fullName })
    .from(kpiDefinitions)
    .leftJoin(products, eq(products.id, kpiDefinitions.productId))
    .innerJoin(creator, eq(creator.id, kpiDefinitions.createdBy))
    .orderBy(asc(kpiDefinitions.name), asc(kpiDefinitions.validFrom));
  return {
    name: idExport.names.kpis,
    headers: [
      h.kpiName,
      h.metric,
      h.period,
      h.productFilter,
      h.rangeFilter,
      h.validFrom,
      h.validTo,
      h.createdBy,
      h.createdAt,
    ],
    rows: rows.map((x) => [
      x.k.name,
      x.k.metric,
      x.k.period,
      x.productName,
      x.k.productRange,
      x.k.validFrom,
      x.k.validTo,
      x.by,
      wib(x.k.createdAt),
    ]),
  };
}

export async function targetsTable(db: Db): Promise<Table> {
  const baUser = alias(users, 'ba_user');
  const creator = alias(users, 'creator');
  const rows = await db
    .select({
      t: targets,
      kpiName: kpiDefinitions.name,
      baName: baUser.fullName,
      outletName: outlets.name,
      by: creator.fullName,
    })
    .from(targets)
    .innerJoin(
      kpiDefinitions,
      and(eq(kpiDefinitions.seriesId, targets.seriesId), isNull(kpiDefinitions.validTo)),
    )
    .leftJoin(baUser, eq(baUser.id, targets.baId))
    .leftJoin(outlets, eq(outlets.id, targets.outletId))
    .innerJoin(creator, eq(creator.id, targets.createdBy))
    .orderBy(asc(kpiDefinitions.name), asc(targets.validFrom));
  return {
    name: idExport.names.targets,
    headers: [
      h.kpiName,
      h.scope,
      h.ba,
      h.outlet,
      h.value,
      h.weight,
      h.cap,
      h.proportional,
      h.rangeStart,
      h.rangeEnd,
      h.validFrom,
      h.validTo,
      h.createdBy,
      h.createdAt,
    ],
    rows: rows.map((x) => [
      x.kpiName,
      x.t.scope,
      x.baName,
      x.outletName,
      x.t.value,
      x.t.weight,
      x.t.capPct,
      yesNo(x.t.proportional),
      x.t.rangeStart,
      x.t.rangeEnd,
      x.t.validFrom,
      x.t.validTo,
      x.by,
      wib(x.t.createdAt),
    ]),
  };
}

export async function auditTable(db: Db, range: Range): Promise<Table> {
  const actor = alias(users, 'actor');
  const start = startOfBusinessDate(range.from as BusinessDate);
  const end = new Date(startOfBusinessDate(range.to as BusinessDate).getTime() + 24 * 3600 * 1000);
  const rows = await db
    .select({ a: auditLog, actorName: actor.fullName })
    .from(auditLog)
    .leftJoin(actor, eq(actor.id, auditLog.actorUserId))
    .where(and(gte(auditLog.at, start), sql`${auditLog.at} < ${end.toISOString()}::timestamptz`))
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(MAX_EXPORT_ROWS + 1);
  tooMany(rows.length);
  const json = (value: unknown): Cell =>
    value === null || value === undefined ? null : JSON.stringify(value);
  return {
    name: idExport.names.audit,
    headers: [h.at, h.actor, h.action, h.entityType, h.entityId, h.reason, h.before, h.after],
    rows: rows.map((x) => [
      wib(x.a.at),
      x.actorName,
      x.a.action,
      x.a.entityType,
      x.a.entityId,
      x.a.reason,
      json(x.a.before),
      json(x.a.after),
    ]),
  };
}
