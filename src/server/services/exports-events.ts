/*
 * Downloads of Revision 10: rupiah value of the sales, KPI results per DA, and the event calendar.
 * They are new kinds beside the older files, whose columns stay as they were (D175).
 */
import { and, asc, desc, eq, gte, isNull, lte, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { parseBusinessDate } from '@/domain/dates';
import type { PromoType } from '@/domain/events';
import { id as t } from '@/lib/i18n/id';
import { idEvents } from '@/lib/i18n/id-events';
import { idExport } from '@/lib/i18n/id-export';
import type { Db } from '../db/client';
import { priceOnSaleDay } from '../db/price';
import {
  outlets,
  products,
  promoEventDiscounts,
  promoEventOutlets,
  promoEvents,
  regions,
  saleItems,
  sales,
  users,
} from '../db/schema';
import { daAnalytics } from './da-analytics';
import type { Cell, Table } from './exports';
import { MAX_EXPORT_ROWS, wib } from './exports-data';
import { attainmentFor } from './kpi';

type Range = { from: string; to: string };
type Scope = {
  regionId?: string | undefined;
  outletId?: string | undefined;
  baId?: string | undefined;
};

const h = idExport.h;
const v = idExport.v;

/** One row per sale line with the price of its day and the rupiah value. */
export async function salesValueTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const conditions: SQL[] = [
    gte(sales.businessDate, range.from),
    lte(sales.businessDate, range.to),
  ];
  if (scope.baId) conditions.push(eq(sales.baId, scope.baId));
  if (scope.outletId) conditions.push(eq(sales.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const seller = alias(users, 'seller');
  const rows = await db
    .select({
      date: sales.businessDate,
      at: sales.serverTime,
      ba: seller.fullName,
      outlet: outlets.name,
      region: regions.name,
      product: products.name,
      qty: saleItems.qty,
      price: priceOnSaleDay,
      voidedAt: sales.voidedAt,
    })
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(seller, eq(seller.id, sales.baId))
    .where(and(...conditions))
    .orderBy(asc(sales.serverTime), asc(products.sortOrder))
    .limit(MAX_EXPORT_ROWS);
  return {
    name: idExport.names.salesValue,
    headers: [
      h.date,
      v.time,
      h.ba,
      h.outlet,
      h.region,
      h.product,
      v.sales,
      v.price,
      v.value,
      v.status,
    ],
    rows: rows.map((r) => [
      r.date,
      wib(r.at),
      r.ba,
      r.outlet,
      r.region,
      r.product,
      r.qty,
      r.price,
      // a cancelled sale stays in the file but is worth nothing
      r.voidedAt ? 0 : r.qty * (r.price ?? 0),
      r.voidedAt ? v.voided : v.active,
    ]),
  };
}

/** The monthly KPI results of every DA for the month of the period's last day. */
export async function attainmentTable(
  db: Db,
  range: Range,
  scope: Scope,
  now: Date,
): Promise<Table> {
  const result = await attainmentFor(
    db,
    {
      period: 'MONTHLY',
      date: parseBusinessDate(range.to),
      baId: scope.baId,
      regionId: scope.regionId,
    },
    now,
  );
  const month = range.to.slice(0, 7);
  const rows: Cell[][] = result.rows.flatMap((row) =>
    row.group.items.map((item): Cell[] => [
      month,
      row.baName,
      row.regionName,
      item.kpiName,
      t.kpi.metric[item.metric],
      item.target,
      Math.round(item.actual * 10) / 10,
      item.pct === null ? null : Math.floor(item.pct * 10) / 10,
      item.status ? t.kpi.status[item.status] : null,
    ]),
  );
  return {
    name: idExport.names.attainment,
    headers: [v.month, h.ba, h.region, v.kpi, 'Metrik', v.target, v.actual, v.pct, v.status],
    rows,
  };
}

async function eventRows(db: Db, range: Range, scope: Scope) {
  const conditions: SQL[] = [
    isNull(promoEvents.deletedAt),
    lte(promoEvents.startDate, range.to),
    gte(promoEvents.endDate, range.from),
  ];
  if (scope.outletId) conditions.push(eq(promoEventOutlets.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  return db
    .select({ event: promoEvents, outlet: outlets.name, by: users.fullName })
    .from(promoEvents)
    .innerJoin(promoEventOutlets, eq(promoEventOutlets.eventId, promoEvents.id))
    .innerJoin(outlets, eq(outlets.id, promoEventOutlets.outletId))
    .innerJoin(users, eq(users.id, promoEvents.createdBy))
    .where(and(...conditions))
    .orderBy(desc(promoEvents.startDate), asc(promoEvents.name), asc(outlets.name))
    .limit(MAX_EXPORT_ROWS);
}

/** One row per event and store. */
export async function eventsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const rows = await eventRows(db, range, scope);
  return {
    name: idExport.names.events,
    headers: [
      v.eventName,
      v.start,
      v.end,
      h.outlet,
      v.types,
      v.otherPromo,
      v.note,
      v.createdBy,
      v.createdAt,
    ],
    rows: rows.map((r) => [
      r.event.name,
      r.event.startDate,
      r.event.endDate,
      r.outlet,
      (r.event.promoTypes as PromoType[]).map((type) => idEvents.types[type]).join(', '),
      r.event.otherPromo,
      r.event.note,
      r.by,
      wib(r.event.createdAt),
    ]),
  };
}

/** The discount percentage of every product of every discount event. */
export async function eventDiscountsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const events = await eventRows(db, range, scope);
  const ids = [...new Set(events.map((r) => r.event.id))];
  const rows: Cell[][] = [];
  if (ids.length > 0) {
    const found = await db
      .select({
        id: promoEvents.id,
        name: promoEvents.name,
        start: promoEvents.startDate,
        end: promoEvents.endDate,
        product: products.name,
        percent: promoEventDiscounts.percent,
      })
      .from(promoEventDiscounts)
      .innerJoin(promoEvents, eq(promoEvents.id, promoEventDiscounts.eventId))
      .innerJoin(products, eq(products.id, promoEventDiscounts.productId))
      .orderBy(desc(promoEvents.startDate), asc(promoEvents.name), asc(products.sortOrder))
      .limit(MAX_EXPORT_ROWS);
    for (const r of found) {
      if (ids.includes(r.id)) rows.push([r.name, r.start, r.end, r.product, r.percent]);
    }
  }
  return {
    name: idExport.names.eventDiscounts,
    headers: [v.eventName, v.start, v.end, h.product, v.percent],
    rows,
  };
}

/** The DA's own file: sales log, products, stores and days of the period (one sheet each). */
export async function daWorkbookTables(
  db: Db,
  baId: string,
  range: Range,
): Promise<{ tables: Table[]; name: string }> {
  const data = await daAnalytics(db, baId, range.from, range.to);
  return {
    name: data.baName,
    tables: [
      {
        name: v.sales,
        headers: [h.date, v.time, h.outlet, h.product, h.units, v.value, v.status],
        rows: data.log.flatMap((sale) =>
          sale.items.map((item): Cell[] => [
            sale.businessDate,
            wib(new Date(sale.serverTime)),
            sale.outletName,
            item.name,
            item.qty,
            sale.voided ? 0 : item.valueIdr,
            sale.voided ? v.voided : v.active,
          ]),
        ),
      },
      {
        name: v.byProduct,
        headers: [h.product, h.units, v.value],
        rows: data.products.map((p) => [p.name, p.units, p.valueIdr]),
      },
      {
        name: v.byStore,
        headers: [h.outlet, v.activeDays, h.units, v.transactionsCount, v.value],
        rows: data.stores.map((s) => [s.name, s.activeDays, s.units, s.transactions, s.valueIdr]),
      },
      {
        name: v.daily,
        headers: [h.date, h.units, v.transactionsCount, v.value],
        rows: data.daily.map((d) => [d.date, d.units, d.transactions, d.valueIdr]),
      },
    ],
  };
}
