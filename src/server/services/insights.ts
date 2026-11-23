import { and, eq, gte, sql } from 'drizzle-orm';
import { COMPETITOR_BRANDS, COMPETITOR_TYPE_LABEL } from '@/domain/competitor';
import { browsingOf } from '@/domain/field';
import type { ScorecardField } from '@/domain/scorecard';
import type { InsightsDto } from '@/lib/api-schemas-ops';
import type { Db } from '../db/client';
import { outlets, regions, scorecards, trafficReports } from '../db/schema';
import { getVisitPlan } from './ops';

/*
 * Insights for the staff dashboards (Revision 6). Every figure is computed from records that
 * already exist; nothing here writes. The data is small (about 70 stores), so the grouping is done
 * in plain code from one query per source, which keeps the rules readable and testable.
 */

const pct = (yes: number, total: number): number | null =>
  total > 0 ? Math.round((yes / total) * 1000) / 10 : null;

/** The `count` months ending with the month of `now`, oldest first, as YYYY-MM (Jakarta). */
export function monthWindow(now: Date, count: number): string[] {
  const jakarta = new Date(now.getTime() + 7 * 3600_000);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

type Tally = { yes: number; total: number };

export async function getInsights(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined; months: number },
): Promise<InsightsDto> {
  const window = monthWindow(now, options.months);
  const sinceDate = `${window[0]}-01`;
  const inRegion = options.regionId ? eq(outlets.regionId, options.regionId) : undefined;

  const cards = await db
    .select({
      outletId: scorecards.outletId,
      outletName: outlets.name,
      regionId: regions.id,
      regionName: regions.name,
      month: sql<string>`to_char(${scorecards.businessDate}, 'YYYY-MM')`,
      yes: scorecards.yesCount,
      total: scorecards.yesTotal,
      answers: scorecards.answers,
      snapshot: scorecards.fieldsSnapshot,
    })
    .from(scorecards)
    .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(gte(scorecards.businessDate, sinceDate), inRegion))
    .orderBy(scorecards.recordedAt);

  const monthAll = new Map<string, Tally & { cards: number; stores: Set<string> }>();
  const regionNames = new Map<string, string>();
  const monthRegion = new Map<string, Map<string, Tally>>();
  const questionStats = new Map<string, Tally & { label: string }>();
  const perStore = new Map<string, { name: string; region: string; cards: Tally[] }>();

  for (const c of cards) {
    const m = monthAll.get(c.month) ?? { yes: 0, total: 0, cards: 0, stores: new Set<string>() };
    m.yes += c.yes;
    m.total += c.total;
    m.cards += 1;
    m.stores.add(c.outletId);
    monthAll.set(c.month, m);

    regionNames.set(c.regionId, c.regionName);
    const byMonth = monthRegion.get(c.regionId) ?? new Map<string, Tally>();
    const cell = byMonth.get(c.month) ?? { yes: 0, total: 0 };
    cell.yes += c.yes;
    cell.total += c.total;
    byMonth.set(c.month, cell);
    monthRegion.set(c.regionId, byMonth);

    const store = perStore.get(c.outletId) ?? {
      name: c.outletName,
      region: c.regionName,
      cards: [],
    };
    store.cards.push({ yes: c.yes, total: c.total });
    perStore.set(c.outletId, store);

    for (const field of c.snapshot as ScorecardField[]) {
      if (field.kind !== 'YESNO') continue;
      const answer = (c.answers as Record<string, unknown>)[field.key];
      if (answer !== 'YA' && answer !== 'TIDAK') continue;
      const q = questionStats.get(field.key) ?? { label: field.label, yes: 0, total: 0 };
      q.label = field.label;
      q.total += 1;
      if (answer === 'YA') q.yes += 1;
      questionStats.set(field.key, q);
    }
  }

  const stores = [...perStore.entries()].map(([outletId, s]) => {
    const latest = s.cards[s.cards.length - 1];
    const previous = s.cards.length > 1 ? s.cards[s.cards.length - 2] : undefined;
    const latestPercent = latest ? pct(latest.yes, latest.total) : null;
    const previousPercent = previous ? pct(previous.yes, previous.total) : null;
    return {
      outletId,
      outletName: s.name,
      regionName: s.region,
      cards: s.cards.length,
      latestPercent,
      previousPercent,
      delta:
        latestPercent !== null && previousPercent !== null
          ? Math.round((latestPercent - previousPercent) * 10) / 10
          : null,
    };
  });
  stores.sort((a, b) => (a.latestPercent ?? 101) - (b.latestPercent ?? 101));

  // competitor tags and the traffic funnel: the newest version of each shift report
  const reports = await db
    .selectDistinctOn([trafficReports.shiftId], {
      businessDate: trafficReports.businessDate,
      visitors: trafficReports.visitors,
      approached: trafficReports.approached,
      browsing: trafficReports.browsing,
      note: trafficReports.note,
      tags: trafficReports.competitorTags,
    })
    .from(trafficReports)
    .innerJoin(outlets, eq(outlets.id, trafficReports.outletId))
    .where(and(gte(trafficReports.businessDate, sinceDate), inRegion))
    .orderBy(trafficReports.shiftId, sql`${trafficReports.revision} desc`);

  const brand = new Map<string, number>();
  const type = new Map<string, number>();
  const compMonth = new Map<string, number>();
  let visitors = 0;
  let approached = 0;
  let browsing = 0;
  // history has no aisle count: those reports stay out of its percentage, never counted as 0
  let visitorsWithAisle = 0;
  let reportsWithAisle = 0;
  for (const r of reports) {
    visitors += r.visitors;
    approached += r.approached;
    const aisle = browsingOf(r);
    if (aisle !== null) {
      browsing += aisle;
      visitorsWithAisle += r.visitors;
      reportsWithAisle += 1;
    }
    const month = String(r.businessDate).slice(0, 7);
    for (const tag of r.tags) {
      const [b, k] = tag.split(':');
      if (!b || !k) continue;
      brand.set(b, (brand.get(b) ?? 0) + 1);
      const label = (COMPETITOR_TYPE_LABEL as Record<string, string>)[k] ?? k;
      type.set(label, (type.get(label) ?? 0) + 1);
      compMonth.set(month, (compMonth.get(month) ?? 0) + 1);
    }
  }
  const ranked = (m: Map<string, number>) =>
    [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  const brandOrder = (key: string) => (COMPETITOR_BRANDS as readonly string[]).indexOf(key);

  const plan = await getVisitPlan(db, now, { regionId: options.regionId });
  const withAlert = (kind: string) => plan.stores.filter((s) => s.alerts.some((a) => a === kind));

  return {
    months: options.months,
    scorecard: {
      byMonth: window.map((month) => {
        const m = monthAll.get(month);
        return {
          month,
          averagePercent: m ? pct(m.yes, m.total) : null,
          cards: m?.cards ?? 0,
          stores: m?.stores.size ?? 0,
        };
      }),
      byRegion: [...regionNames.entries()]
        .map(([regionId, regionName]) => {
          const byMonth = monthRegion.get(regionId);
          const points = window.map((month) => {
            const cell = byMonth?.get(month);
            return { month, averagePercent: cell ? pct(cell.yes, cell.total) : null };
          });
          const latest = [...points].reverse().find((p) => p.averagePercent !== null);
          return { regionId, regionName, points, latestPercent: latest?.averagePercent ?? null };
        })
        .sort((a, b) => a.regionName.localeCompare(b.regionName)),
      questions: [...questionStats.entries()]
        .map(([key, q]) => ({
          key,
          label: q.label,
          yes: q.yes,
          total: q.total,
          percent: pct(q.yes, q.total),
        }))
        .sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101)),
      stores,
    },
    competitors: {
      reports: reports.length,
      byBrand: ranked(brand).sort(
        (a, b) => b.count - a.count || brandOrder(a.key) - brandOrder(b.key),
      ),
      byType: ranked(type),
      byMonth: window.map((month) => ({ month, count: compMonth.get(month) ?? 0 })),
    },
    traffic: {
      reports: reports.length,
      visitors,
      approached,
      browsing: reportsWithAisle > 0 ? browsing : null,
      approachedPercent: pct(approached, visitors),
      browsingPercent: pct(browsing, visitorsWithAisle),
    },
    visits: {
      stores: plan.stores.length,
      outOfStock: withAlert('OUT_OF_STOCK').length,
      noStockVisit: withAlert('NO_STOCK_VISIT').length,
      noScorecard: withAlert('NO_SCORECARD').length,
      healthy: plan.stores.filter((s) => s.alerts.length === 0).length,
    },
  };
}
