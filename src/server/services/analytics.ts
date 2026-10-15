import { and, asc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import {
  averageBasket,
  COVER_WINDOW_DAYS,
  daysOfCoverTenths,
  discountRatioBps,
  previousRange,
  restockSuggestion,
  sellThroughBps,
} from '@/domain/analytics';
import { addDays, type BusinessDate, businessDateOf, startOfBusinessDate } from '@/domain/dates';
import type {
  AnomalyDto,
  BreakdownDto,
  BreakdownRowDto,
  HeatmapDto,
  KpiDto,
  LedgerRowDto,
  LiveDto,
  OverviewDto,
  PromoPerformanceDto,
  RestockSuggestionsDto,
  StockMatrixDto,
} from '@/lib/api-schemas-analytics';
import { id as t } from '@/lib/i18n/id';
import type { Db } from '../db/client';
import { outlets, products, stockBalances, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { getIntSetting } from './settings';

export type Filter = {
  from: BusinessDate;
  to: BusinessDate;
  outletId?: string | undefined;
  userId?: string | undefined;
};

const num = (value: unknown): number => Number(value ?? 0);

/** The period of a request: the last 7 business days (today included) unless given. */
export function filterFrom(
  query: {
    from?: string | undefined;
    to?: string | undefined;
    outletId?: string | undefined;
    userId?: string | undefined;
  },
  now: Date,
): Filter {
  const to = (query.to ?? businessDateOf(now)) as BusinessDate;
  const from = (query.from ?? addDays(to, -6)) as BusinessDate;
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { from: a, to: b, outletId: query.outletId, userId: query.userId };
}
const none = sql``;

/** [start, end) instants of the business dates `from` to `to` inclusive. */
function bounds(f: Pick<Filter, 'from' | 'to'>) {
  return {
    start: startOfBusinessDate(f.from),
    end: startOfBusinessDate(addDays(f.to, 1)),
  };
}

/** Completed sales of the period (alias o): the single definition of "non voided sales". */
function salesCond(f: Filter): SQL {
  return sql`o.status = 'completed'
    and o.business_date >= ${f.from}::date and o.business_date <= ${f.to}::date
    ${f.outletId ? sql`and o.outlet_id = ${f.outletId}::uuid` : none}
    ${f.userId ? sql`and o.created_by = ${f.userId}::uuid` : none}`;
}

/**
 * Approved returns of the period (aliases r, o): counted in the period they were approved in,
 * attributed to the outlet and the BA of the original sale (4.8, 4.10).
 */
function returnsCond(f: Filter): SQL {
  const { start, end } = bounds(f);
  return sql`r.type = 'return' and r.status = 'approved'
    and r.decided_at >= ${start.toISOString()}::timestamptz
    and r.decided_at < ${end.toISOString()}::timestamptz
    ${f.outletId ? sql`and o.outlet_id = ${f.outletId}::uuid` : none}
    ${f.userId ? sql`and o.created_by = ${f.userId}::uuid` : none}`;
}

type Group = {
  key: string;
  orders: number;
  gross: number;
  discount: number;
  refunds: number;
  net: number;
  units: number;
};

const emptyGroup = (key: string): Group => ({
  key,
  orders: 0,
  gross: 0,
  discount: 0,
  refunds: 0,
  net: 0,
  units: 0,
});

type OrderFact = {
  date: string;
  outlet: string;
  ba: string;
  orders: number;
  gross: number;
  discount: number;
  net: number;
};
type LineFact = {
  date: string;
  outlet: string;
  ba: string;
  product: string;
  orders: number;
  units: number;
  gifts: number;
  gross: number;
  discount: number;
  net: number;
};
type ReturnFact = {
  date: string;
  outlet: string;
  ba: string;
  product: string;
  refunds: number;
  units: number;
};
type Facts = { orders: OrderFact[]; lines: LineFact[]; returns: ReturnFact[] };

/**
 * The three small result sets every analytics view is built from: sales per day, outlet and BA,
 * lines per day, outlet, BA and SKU, and approved returns per day (of approval), outlet, BA and
 * SKU. One pass over the sales tables serves the KPIs, the trend and every breakdown, which is
 * what keeps the dashboard fast on a million lines. All definitions of 4.10 are applied in SQL
 * (completed sales only, gifts apart, returns by the date they were approved) and in `rollup`.
 */
async function loadFacts(db: Db, f: Filter): Promise<Facts> {
  // the daily fact tables hold completed sales only (see migration 0006)
  const where = sql`business_date >= ${f.from}::date and business_date <= ${f.to}::date
    ${f.outletId ? sql`and outlet_id = ${f.outletId}::uuid` : none}
    ${f.userId ? sql`and user_id = ${f.userId}::uuid` : none}`;
  const [orders, lines, returns] = await Promise.all([
    db.execute<Record<string, string>>(sql`
      select to_char(business_date, 'YYYY-MM-DD') as d, outlet_id::text as outlet,
             user_id::text as ba, orders as n, gross, discount, net
      from sales_daily_orders where ${where}`),
    db.execute<Record<string, string>>(sql`
      select to_char(business_date, 'YYYY-MM-DD') as d, outlet_id::text as outlet,
             user_id::text as ba, product_id::text as product, orders as n, units,
             gift_units as gifts, gross, discount, net
      from sales_daily_lines where ${where}`),
    db.execute<Record<string, string>>(sql`
      select ((r.decided_at at time zone 'Asia/Jakarta')::date)::text as d,
             o.outlet_id::text as outlet, o.created_by::text as ba, i.product_id::text as product,
             coalesce(sum(i.refund_amount), 0) as refunds,
             coalesce(sum(i.approved_qty) filter (where i.condition = 'resalable'), 0) as units
      from stock_request_items i
      join stock_requests r on r.id = i.request_id
      join sales_orders o on o.id = i.order_id
      where ${returnsCond(f)} group by 1, 2, 3, 4`),
  ]);
  return {
    orders: orders.map((r) => ({
      date: String(r.d),
      outlet: String(r.outlet),
      ba: String(r.ba),
      orders: num(r.n),
      gross: num(r.gross),
      discount: num(r.discount),
      net: num(r.net),
    })),
    lines: lines.map((r) => ({
      date: String(r.d),
      outlet: String(r.outlet),
      ba: String(r.ba),
      product: String(r.product),
      orders: num(r.n),
      units: num(r.units),
      gifts: num(r.gifts),
      gross: num(r.gross),
      discount: num(r.discount),
      net: num(r.net),
    })),
    returns: returns.map((r) => ({
      date: String(r.d),
      outlet: String(r.outlet),
      ba: String(r.ba),
      product: String(r.product),
      refunds: num(r.refunds),
      units: num(r.units),
    })),
  };
}

type Dimension = 'outlet' | 'ba' | 'sku' | 'day';

/** Adds the facts of dates inside [from, to] into one group per key of the dimension. */
function rollup(
  facts: Facts,
  dimension: Dimension,
  from?: string,
  to?: string,
): Map<string, Group> {
  const map = new Map<string, Group>();
  const inside = (date: string) =>
    (from === undefined || date >= from) && (to === undefined || date <= to);
  const get = (key: string) => {
    let group = map.get(key);
    if (!group) {
      group = emptyGroup(key);
      map.set(key, group);
    }
    return group;
  };
  const keyOf = (fact: { date: string; outlet: string; ba: string; product?: string }): string =>
    dimension === 'outlet'
      ? fact.outlet
      : dimension === 'ba'
        ? fact.ba
        : dimension === 'day'
          ? fact.date
          : (fact.product ?? '');

  if (dimension === 'sku') {
    for (const l of facts.lines) {
      if (!inside(l.date)) continue;
      const g = get(l.product);
      g.orders += l.orders;
      g.gross += l.gross;
      g.discount += l.discount;
      g.net += l.net;
      g.units += l.units;
    }
  } else {
    for (const o of facts.orders) {
      if (!inside(o.date)) continue;
      const g = get(keyOf(o));
      g.orders += o.orders;
      g.gross += o.gross;
      g.discount += o.discount;
      g.net += o.net;
    }
    for (const l of facts.lines) {
      if (inside(l.date)) get(keyOf(l)).units += l.units;
    }
  }
  for (const r of facts.returns) {
    if (!inside(r.date)) continue;
    const g = get(keyOf(r));
    g.refunds += r.refunds;
    g.net -= r.refunds;
    g.units -= r.units;
  }
  return map;
}

function totalsOf(facts: Facts, from?: string, to?: string): KpiDto {
  const inside = (date: string) =>
    (from === undefined || date >= from) && (to === undefined || date <= to);
  let orders = 0,
    gross = 0,
    discount = 0,
    salesNet = 0,
    units = 0,
    giftUnits = 0,
    refunds = 0,
    back = 0;
  for (const o of facts.orders) {
    if (!inside(o.date)) continue;
    orders += o.orders;
    gross += o.gross;
    discount += o.discount;
    salesNet += o.net;
  }
  for (const l of facts.lines) {
    if (!inside(l.date)) continue;
    units += l.units;
    giftUnits += l.gifts;
  }
  for (const r of facts.returns) {
    if (!inside(r.date)) continue;
    refunds += r.refunds;
    back += r.units;
  }
  const netRevenue = salesNet - refunds;
  return {
    orders,
    gross,
    discount,
    salesNet,
    refunds,
    netRevenue,
    units: units - back,
    giftUnits,
    averageBasket: averageBasket(netRevenue, orders),
    discountBps: discountRatioBps(discount, gross),
  };
}

export async function kpis(db: Db, f: Filter): Promise<KpiDto> {
  return totalsOf(await loadFacts(db, f));
}

/** On hand at the end of the period: the balance now minus the movements after that instant. */
async function onHandAtEnd(
  db: Db,
  f: Filter,
  by: 'outlet' | 'product',
): Promise<Map<string, number>> {
  const { end } = bounds(f);
  const column = by === 'outlet' ? sql`outlet_id` : sql`product_id`;
  const outletOnly = f.outletId ? sql`where outlet_id = ${f.outletId}::uuid` : none;
  const outletAnd = f.outletId ? sql`and outlet_id = ${f.outletId}::uuid` : none;
  const [balances, after] = await Promise.all([
    db.execute<Record<string, string>>(sql`
      select ${column}::text as key, coalesce(sum(qty_on_hand), 0) as qty
      from stock_balances ${outletOnly} group by 1`),
    db.execute<Record<string, string>>(sql`
      select ${column}::text as key, coalesce(sum(qty_delta), 0) as qty
      from stock_movements where created_at >= ${end.toISOString()}::timestamptz ${outletAnd}
      group by 1`),
  ]);
  const result = new Map<string, number>();
  for (const row of balances) result.set(String(row.key), num(row.qty));
  for (const row of after) {
    result.set(String(row.key), (result.get(String(row.key)) ?? 0) - num(row.qty));
  }
  return result;
}

/** Units sold per product in the 14 business days that end on `to` (net of resalable returns). */
async function unitsInWindow(
  db: Db,
  to: BusinessDate,
  outletId?: string,
): Promise<Map<string, number>> {
  const from = addDays(to, -(COVER_WINDOW_DAYS - 1));
  const facts = await loadFacts(db, { from, to, outletId });
  const map = new Map<string, number>();
  for (const [key, group] of rollup(facts, 'sku')) map.set(key, group.units);
  return map;
}

export async function breakdown(db: Db, f: Filter, dimension: Dimension): Promise<BreakdownDto> {
  const [facts, names] = await Promise.all([loadFacts(db, f), labelsFor(db, dimension)]);
  const grouped = rollup(facts, dimension);

  let onHand: Map<string, number> | null = null;
  let cover: Map<string, number> | null = null;
  if (dimension === 'outlet') onHand = await onHandAtEnd(db, f, 'outlet');
  if (dimension === 'sku') {
    [onHand, cover] = await Promise.all([
      onHandAtEnd(db, f, 'product'),
      unitsInWindow(db, f.to, f.outletId),
    ]);
  }

  const keys = new Set(grouped.keys());
  if (dimension !== 'day' && onHand) for (const key of onHand.keys()) keys.add(key);

  const rows: BreakdownRowDto[] = [...keys].map((key) => {
    const g = grouped.get(key) ?? emptyGroup(key);
    const end = onHand ? (onHand.get(key) ?? 0) : null;
    const label = names.get(key);
    return {
      key,
      label: dimension === 'day' ? key : (label?.label ?? key),
      sublabel: label?.sublabel ?? null,
      orders: g.orders,
      gross: g.gross,
      discount: g.discount,
      refunds: g.refunds,
      net: g.net,
      units: g.units,
      onHandEnd: end,
      sellThroughBps: end === null ? null : sellThroughBps(g.units, end),
      coverTenths:
        dimension === 'sku' && cover && end !== null
          ? daysOfCoverTenths(end, cover.get(key) ?? 0)
          : null,
    };
  });
  rows.sort((a, b) => (dimension === 'day' ? (a.key < b.key ? -1 : 1) : b.net - a.net));
  return { dimension, from: f.from, to: f.to, rows };
}

async function labelsFor(
  db: Db,
  dimension: Dimension,
): Promise<Map<string, { label: string; sublabel: string | null }>> {
  const labels = new Map<string, { label: string; sublabel: string | null }>();
  if (dimension === 'outlet') {
    for (const o of await db.select().from(outlets))
      labels.set(o.id, { label: o.name, sublabel: o.code });
  } else if (dimension === 'ba') {
    for (const u of await db.select().from(users))
      labels.set(u.id, { label: u.fullName, sublabel: u.username });
  } else if (dimension === 'sku') {
    for (const p of await db.select().from(products))
      labels.set(p.id, { label: p.name, sublabel: p.skuCode });
  }
  return labels;
}

export async function overview(db: Db, f: Filter): Promise<OverviewDto> {
  const previous = previousRange(f);
  // one pass over the two periods together, split by date in memory
  const facts = await loadFacts(db, { ...f, from: previous.from as BusinessDate });
  const current = totalsOf(facts, f.from, f.to);
  const before = totalsOf(facts, previous.from, previous.to);
  const days = rollup(facts, 'day', f.from, f.to);
  const skus = rollup(facts, 'sku', f.from, f.to);
  const bas = rollup(facts, 'ba', f.from, f.to);

  // a point for every day of the period, so a quiet day shows as zero
  const trend: OverviewDto['trend'] = [];
  for (let day = f.from; day <= f.to; day = addDays(day, 1)) {
    const g = days.get(day);
    trend.push({
      date: day,
      netRevenue: g?.net ?? 0,
      units: g?.units ?? 0,
      orders: g?.orders ?? 0,
    });
  }

  const [all, names] = await Promise.all([
    db
      .select({ id: products.id, skuCode: products.skuCode, name: products.name })
      .from(products)
      .where(eq(products.isActive, true)),
    db.select().from(users),
  ]);
  const ranked = all
    .map((p) => ({
      productId: p.id,
      skuCode: p.skuCode,
      name: p.name,
      units: skus.get(p.id)?.units ?? 0,
      net: skus.get(p.id)?.net ?? 0,
    }))
    .sort((a, b) => b.units - a.units || (a.skuCode < b.skuCode ? -1 : 1));

  const nameOf = new Map(names.map((u) => [u.id, u.fullName]));
  const leaderboard = [...bas.values()]
    .map((g) => ({
      userId: g.key,
      name: nameOf.get(g.key) ?? g.key,
      orders: g.orders,
      netRevenue: g.net,
      units: g.units,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue)
    .slice(0, 10);

  return {
    from: f.from,
    to: f.to,
    previousFrom: previous.from,
    previousTo: previous.to,
    current,
    previous: before,
    trend,
    topSkus: ranked.slice(0, 5),
    bottomSkus: [...ranked].reverse().slice(0, 5),
    leaderboard,
  };
}

/** Orders and net sales by weekday and hour in Asia/Jakarta (sales only, returns excluded). */
export async function heatmap(db: Db, f: Filter): Promise<HeatmapDto> {
  const rows = await db.execute<Record<string, string>>(sql`
    select extract(isodow from o.occurred_at at time zone 'Asia/Jakarta')::int as weekday,
           extract(hour from o.occurred_at at time zone 'Asia/Jakarta')::int as hour,
           count(*) as orders, coalesce(sum(o.grand_total), 0) as net
    from sales_orders o where ${salesCond(f)} group by 1, 2 order by 1, 2`);
  return {
    from: f.from,
    to: f.to,
    cells: rows.map((r) => ({
      weekday: num(r.weekday),
      hour: num(r.hour),
      orders: num(r.orders),
      net: num(r.net),
    })),
  };
}

/**
 * Per promotion: uses (orders it touched), discount given, revenue of those orders, and units sold
 * in promoted lines now versus the equal period before (4.5, "promotion performance").
 * Line promotions count the lines they were applied to; basket and gift promotions count the
 * units of the orders they touched.
 */
export async function promoPerformance(db: Db, f: Filter): Promise<PromoPerformanceDto> {
  const previous = previousRange(f);
  const prev: Filter = {
    ...f,
    from: previous.from as BusinessDate,
    to: previous.to as BusinessDate,
  };

  const usage = async (range: Filter) =>
    db.execute<Record<string, string>>(sql`
      select p.id::text as id, p.name, p.type, p.status,
             count(distinct op.order_id) as uses,
             coalesce(sum(op.amount), 0) as discount,
             coalesce((select sum(o2.grand_total) from sales_orders o2
                       where o2.id in (select op2.order_id from order_promotions op2
                                       where op2.promotion_id = p.id)
                         and o2.status = 'completed'
                         and o2.business_date >= ${range.from}::date
                         and o2.business_date <= ${range.to}::date
                         ${range.outletId ? sql`and o2.outlet_id = ${range.outletId}::uuid` : none}
                         ${range.userId ? sql`and o2.created_by = ${range.userId}::uuid` : none}), 0) as revenue,
             coalesce(sum((select coalesce(sum(l.qty), 0) from sales_order_lines l
                           where l.order_id = op.order_id and not l.is_gift
                             and (p.type in ('BASKET_PERCENT', 'BASKET_AMOUNT', 'GIFT_WITH_PURCHASE')
                                  or l.applied_promotions @> jsonb_build_array(
                                       jsonb_build_object('promotionId', p.id::text))))), 0) as units
      from promotions p
      left join order_promotions op on op.promotion_id = p.id
        and op.order_id in (select o.id from sales_orders o where ${salesCond(range)})
      group by p.id order by p.name`);

  const [now, before] = await Promise.all([usage(f), usage(prev)]);
  const beforeUnits = new Map(before.map((r) => [String(r.id), num(r.units)]));
  return {
    from: f.from,
    to: f.to,
    rows: now.map((r) => ({
      promotionId: String(r.id),
      name: String(r.name),
      type: String(r.type),
      status: String(r.status),
      uses: num(r.uses),
      discountGiven: num(r.discount),
      revenueOfOrders: num(r.revenue),
      promotedUnits: num(r.units),
      previousPromotedUnits: beforeUnits.get(String(r.id)) ?? 0,
    })),
  };
}

export async function stockMatrix(db: Db): Promise<StockMatrixDto> {
  const outletRows = await db
    .select()
    .from(outlets)
    .where(eq(outlets.isActive, true))
    .orderBy(asc(outlets.code));
  const productRows = await db
    .select()
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.skuCode));
  const balances = await db.select().from(stockBalances);
  const activeOutlets = new Set(outletRows.map((o) => o.id));
  const activeProducts = new Set(productRows.map((p) => p.id));
  return {
    lowStockThreshold: await getIntSetting(db, 'low_stock_threshold', 2),
    outlets: outletRows.map((o) => ({
      id: o.id,
      code: o.code,
      name: o.name,
      initialized: o.stockInitializedAt !== null,
    })),
    products: productRows.map((p) => ({ id: p.id, skuCode: p.skuCode, name: p.name })),
    cells: balances
      .filter((b) => activeOutlets.has(b.outletId) && activeProducts.has(b.productId))
      .map((b) => ({ outletId: b.outletId, productId: b.productId, onHand: b.qtyOnHand })),
  };
}

export async function restockSuggestions(
  db: Db,
  today: BusinessDate,
  outletId?: string,
): Promise<RestockSuggestionsDto> {
  const lowStockThreshold = await getIntSetting(db, 'low_stock_threshold', 2);
  const coverThresholdDays = await getIntSetting(db, 'cover_days_threshold', 3);
  const from = addDays(today, -(COVER_WINDOW_DAYS - 1));

  const sold = await db.execute<Record<string, string>>(sql`
    select outlet_id::text as outlet_id, product_id::text as product_id, sum(units) as units
    from sales_daily_lines
    where business_date >= ${from}::date and business_date <= ${today}::date
      ${outletId ? sql`and outlet_id = ${outletId}::uuid` : none}
    group by outlet_id, product_id`);
  const units = new Map(sold.map((r) => [`${r.outlet_id}:${r.product_id}`, num(r.units)]));

  const positions = await db.execute<Record<string, string>>(sql`
    select b.outlet_id::text as outlet_id, o.name as outlet_name, b.product_id::text as product_id,
           p.sku_code, p.name, b.qty_on_hand
    from stock_balances b
    join outlets o on o.id = b.outlet_id and o.is_active and o.stock_initialized_at is not null
    join products p on p.id = b.product_id and p.is_active
    ${outletId ? sql`where b.outlet_id = ${outletId}::uuid` : none}`);

  const items: RestockSuggestionsDto['items'] = [];
  for (const row of positions) {
    const onHand = num(row.qty_on_hand);
    const unitsIn14Days = units.get(`${row.outlet_id}:${row.product_id}`) ?? 0;
    const suggestedQty = restockSuggestion({
      onHand,
      unitsInWindow: unitsIn14Days,
      lowStockThreshold,
      coverThresholdDays,
    });
    if (suggestedQty === null) continue;
    items.push({
      outletId: String(row.outlet_id),
      outletName: String(row.outlet_name),
      productId: String(row.product_id),
      skuCode: String(row.sku_code),
      name: String(row.name),
      onHand,
      unitsIn14Days,
      coverTenths: daysOfCoverTenths(onHand, unitsIn14Days),
      suggestedQty,
    });
  }
  // most urgent first: least cover, then least on hand
  items.sort(
    (a, b) =>
      (a.coverTenths ?? Number.MAX_SAFE_INTEGER) - (b.coverTenths ?? Number.MAX_SAFE_INTEGER) ||
      a.onHand - b.onHand ||
      (a.skuCode < b.skuCode ? -1 : 1),
  );
  return { coverThresholdDays, lowStockThreshold, items };
}

/** The ledger of one SKU at one outlet, newest first, with the balance after each movement. */
export async function ledgerOf(
  db: Db,
  q: { outletId: string; productId: string; limit: number; cursor?: string | undefined },
): Promise<{ items: LedgerRowDto[]; nextCursor: string | null }> {
  let after = none;
  if (q.cursor) {
    const [at, rowId] = decodeCursor(q.cursor, 2) as [string, string];
    after = sql`where (t.created_at, t.id) < (${at}::timestamptz, ${rowId})`;
  }
  const rows = await db.execute<Record<string, string>>(sql`
    select * from (
      select m.id::text as id, m.created_at, m.type, m.qty_delta, m.reason, m.ref_type,
             m.ref_id::text as ref_id, u.full_name as by_name,
             sum(m.qty_delta) over (order by m.created_at, m.id) as balance_after
      from stock_movements m join users u on u.id = m.created_by
      where m.outlet_id = ${q.outletId}::uuid and m.product_id = ${q.productId}::uuid
    ) t ${after}
    order by t.created_at desc, t.id desc limit ${q.limit + 1}`);
  const hasMore = rows.length > q.limit;
  const page = hasMore ? rows.slice(0, q.limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      id: String(r.id),
      at: new Date(String(r.created_at)).toISOString(),
      type: String(r.type),
      qtyDelta: num(r.qty_delta),
      balanceAfter: num(r.balance_after),
      reason: r.reason ? String(r.reason) : null,
      refType: String(r.ref_type),
      refId: r.ref_id ? String(r.ref_id) : null,
      byName: String(r.by_name),
    })),
    nextCursor:
      hasMore && last
        ? encodeCursor([new Date(String(last.created_at)).toISOString(), String(last.id)])
        : null,
  };
}

// ---- anomalies (3.3) and the live panels

/** Tunable in one place; see ASSUMPTIONS A75. */
export const ANOMALY_RULES = {
  discountWindowDays: 30,
  discountMinOrders: 5,
  discountMinBps: 1_000,
  discountTeamMultiple: 2,
  basketWindowDays: 7,
  basketHistoryDays: 60,
  basketMultiple: 3,
  basketMinAmount: 500_000,
  voidWindowDays: 7,
  voidMin: 3,
  inactiveDays: 3,
  adjustWindowDays: 7,
  adjustMinUnits: 5,
} as const;

export async function anomalies(db: Db, now: Date): Promise<AnomalyDto[]> {
  const today = businessDateOf(now);
  const found: AnomalyDto[] = [];
  const R = ANOMALY_RULES;
  const iso = (value: unknown) => (value ? new Date(String(value)).toISOString() : null);
  const rows = (query: SQL) => db.execute<Record<string, string>>(query);

  const discountFrom = addDays(today, -(R.discountWindowDays - 1));
  const historyFrom = addDays(today, -(R.basketHistoryDays - 1));
  const voidFrom = startOfBusinessDate(addDays(today, -(R.voidWindowDays - 1)));
  const quietSince = startOfBusinessDate(addDays(today, -(R.inactiveDays - 1)));
  const adjustFrom = startOfBusinessDate(addDays(today, -(R.adjustWindowDays - 1)));

  // the six checks are independent: ask for all of them at once
  const [perBa, avgRows, voids, quiet, adjusts, uncounted] = await Promise.all([
    rows(sql`
      select o.created_by::text as id, u.full_name as name, count(*) as orders,
             sum(o.gross_subtotal) as gross, sum(o.discount_total) as discount
      from sales_orders o join users u on u.id = o.created_by
      where o.status = 'completed' and u.role = 'sales'
        and o.business_date >= ${discountFrom}::date and o.business_date <= ${today}::date
      group by 1, 2`),
    rows(sql`
      select coalesce(avg(grand_total), 0)::bigint as avg from sales_orders
      where status = 'completed' and business_date >= ${historyFrom}::date
        and business_date <= ${today}::date`),
    rows(sql`
      select o.created_by::text as id, u.full_name as name, count(*) as n, max(o.voided_at) as last
      from sales_orders o join users u on u.id = o.created_by
      where o.status = 'voided' and o.voided_at >= ${voidFrom.toISOString()}::timestamptz
      group by 1, 2 having count(*) >= ${R.voidMin}`),
    rows(sql`
      select u.id::text as id, u.full_name as name,
             (select max(o.created_at) from sales_orders o
              where o.created_by = u.id and o.status = 'completed') as last
      from users u where u.role = 'sales' and u.is_active`),
    rows(sql`
      select m.id::text as id, p.name || ' (' || o.code || ')' as name, abs(m.qty_delta) as units,
             m.created_at
      from stock_movements m join products p on p.id = m.product_id
      join outlets o on o.id = m.outlet_id
      where m.type = 'adjustment' and abs(m.qty_delta) >= ${R.adjustMinUnits}
        and m.created_at >= ${adjustFrom.toISOString()}::timestamptz
      order by m.created_at desc limit 10`),
    db
      .select()
      .from(outlets)
      .where(and(eq(outlets.isActive, true), isNull(outlets.stockInitializedAt))),
  ]);

  // 1. a BA whose discount ratio is far above the team's
  const teamGross = perBa.reduce((sum, r) => sum + num(r.gross), 0);
  const teamDiscount = perBa.reduce((sum, r) => sum + num(r.discount), 0);
  const teamBps = discountRatioBps(teamDiscount, teamGross);
  for (const r of perBa) {
    const bps = discountRatioBps(num(r.discount), num(r.gross));
    if (
      num(r.orders) >= R.discountMinOrders &&
      bps >= R.discountMinBps &&
      bps >= teamBps * R.discountTeamMultiple
    ) {
      found.push({
        kind: 'high_discount',
        subjectId: String(r.id),
        subjectName: String(r.name),
        value: bps,
        baseline: teamBps,
        at: null,
      });
    }
  }

  // 2. a sale far outside the normal basket
  const average = num(avgRows[0]?.avg);
  if (average > 0) {
    const limit = Math.max(R.basketMinAmount, average * R.basketMultiple);
    const big = await rows(sql`
      select o.id::text as id, o.receipt_no, o.grand_total, o.created_at
      from sales_orders o
      where o.status = 'completed' and o.grand_total >= ${limit}
        and o.business_date >= ${addDays(today, -(R.basketWindowDays - 1))}::date
      order by o.grand_total desc limit 10`);
    for (const r of big) {
      found.push({
        kind: 'large_basket',
        subjectId: String(r.id),
        subjectName: String(r.receipt_no),
        value: num(r.grand_total),
        baseline: average,
        at: iso(r.created_at),
      });
    }
  }

  // 3. repeated voids
  for (const r of voids) {
    found.push({
      kind: 'repeated_voids',
      subjectId: String(r.id),
      subjectName: String(r.name),
      value: num(r.n),
      baseline: R.voidMin,
      at: iso(r.last),
    });
  }

  // 4. a BA without a sale for three business days
  for (const r of quiet) {
    const last = r.last ? new Date(String(r.last)) : null;
    if (last && last >= quietSince) continue;
    const days = last
      ? Math.max(R.inactiveDays, Math.floor((now.getTime() - last.getTime()) / 86_400_000))
      : 999;
    found.push({
      kind: 'inactive_ba',
      subjectId: String(r.id),
      subjectName: String(r.name),
      value: days,
      baseline: R.inactiveDays,
      at: last ? last.toISOString() : null,
    });
  }

  // 5. large stock adjustments
  for (const r of adjusts) {
    found.push({
      kind: 'large_adjustment',
      subjectId: String(r.id),
      subjectName: String(r.name),
      value: num(r.units),
      baseline: R.adjustMinUnits,
      at: iso(r.created_at),
    });
  }

  // 6. an active outlet whose opening stock was never counted
  for (const o of uncounted) {
    found.push({
      kind: 'outlet_not_initialized',
      subjectId: o.id,
      subjectName: o.name,
      value: 0,
      baseline: null,
      at: null,
    });
  }
  return found;
}

export async function positions(db: Db, now: Date): Promise<LiveDto['positions']> {
  const today = businessDateOf(now);
  const idleHours = await getIntSetting(db, 'idle_hours_threshold', 4);
  const rows = await db.execute<Record<string, string>>(sql`
    select u.id::text as id, u.full_name as name,
           s.outlet_id::text as outlet_id, o.name as outlet_name, s.started_at,
           greatest(
             (select max(created_at) from sales_orders where created_by = u.id),
             (select max(created_at) from stock_requests where requested_by = u.id),
             s.started_at) as last_activity
    from users u
    left join lateral (
      select * from outlet_sessions os where os.user_id = u.id and os.ended_at is null
      order by os.started_at desc limit 1) s on true
    left join outlets o on o.id = s.outlet_id
    where u.role = 'sales' and u.is_active
    order by u.full_name`);
  return rows.map((r) => {
    const since = r.started_at ? new Date(String(r.started_at)) : null;
    // an open session from an earlier business day counts as ended (4.9)
    const current = since !== null && businessDateOf(since) === today;
    const last = r.last_activity ? new Date(String(r.last_activity)) : null;
    return {
      userId: String(r.id),
      name: String(r.name),
      outletId: current ? String(r.outlet_id) : null,
      outletName: current ? String(r.outlet_name) : null,
      since: current && since ? since.toISOString() : null,
      lastActivityAt: last ? last.toISOString() : null,
      idle: current && last !== null && now.getTime() - last.getTime() > idleHours * 3_600_000,
    };
  });
}

export async function feed(db: Db, limit = 20): Promise<LiveDto['feed']> {
  const sales = await db.execute<Record<string, string>>(sql`
    select o.receipt_no, o.grand_total, o.created_at, u.full_name, ot.name as outlet
    from sales_orders o join users u on u.id = o.created_by join outlets ot on ot.id = o.outlet_id
    order by o.created_at desc limit ${limit}`);
  const voided = await db.execute<Record<string, string>>(sql`
    select o.receipt_no, o.grand_total, o.voided_at, o.void_reason, u.full_name
    from sales_orders o join users u on u.id = o.voided_by
    where o.status = 'voided' order by o.voided_at desc limit 5`);
  const requests = await db.execute<Record<string, string>>(sql`
    select r.type, r.created_at, u.full_name, ot.name as outlet
    from stock_requests r join users u on u.id = r.requested_by join outlets ot on ot.id = r.outlet_id
    order by r.created_at desc limit 5`);

  const fill = (template: string, values: Record<string, string>) =>
    template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');
  const items: LiveDto['feed'] = [
    ...sales.map((r) => ({
      kind: 'sale' as const,
      at: new Date(String(r.created_at)).toISOString(),
      title: fill(t.feed.sale, { receipt: String(r.receipt_no) }),
      detail: fill(t.feed.saleDetail, { name: String(r.full_name), outlet: String(r.outlet) }),
      amount: num(r.grand_total),
    })),
    ...voided.map((r) => ({
      kind: 'void' as const,
      at: new Date(String(r.voided_at)).toISOString(),
      title: fill(t.feed.void, { receipt: String(r.receipt_no) }),
      detail: fill(t.feed.voidDetail, {
        name: String(r.full_name),
        reason: String(r.void_reason ?? ''),
      }),
      amount: num(r.grand_total),
    })),
    ...requests.map((r) => ({
      kind: 'request' as const,
      at: new Date(String(r.created_at)).toISOString(),
      title: fill(t.feed.request, {
        kind: t.requests.kind[String(r.type) as keyof typeof t.requests.kind] ?? String(r.type),
      }),
      detail: fill(t.feed.requestDetail, { name: String(r.full_name), outlet: String(r.outlet) }),
      amount: null,
    })),
  ];
  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}
