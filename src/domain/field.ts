/**
 * Field data rules: the Data Traffic funnel and the low stock reading of a stock visit.
 * Pure functions; the services feed them rows and the screens show what they return.
 */

export type TrafficFigures = {
  visitors: number;
  approached: number;
  browsing: number;
};

/**
 * The history import (before the DA app asked this question) writes a note that starts with this
 * text and stores 0 for the aisle count, because the table requires a number. That 0 is not a
 * measurement. Rows are never rewritten (the table is append only), so the meaning is read here.
 */
export const HISTORY_TRAFFIC_NOTE_PREFIX = 'Data history';

/**
 * The number of people who entered the derma skincare aisle, or null when it was never asked
 * ("tidak tersedia"). A missing value must never be shown or averaged as a real zero (R8).
 */
export function browsingOf(row: { browsing: number; note: string | null }): number | null {
  if (row.browsing === 0 && row.note?.startsWith(HISTORY_TRAFFIC_NOTE_PREFIX)) return null;
  return row.browsing;
}

export type TrafficProblem = 'approached_over_visitors' | 'browsing_over_visitors';

/**
 * The numbers must make sense together: nobody can be approached, or look around the counter,
 * without having come into the shop. Returns the first thing that does not add up.
 */
export function trafficProblem(figures: TrafficFigures): TrafficProblem | null {
  if (figures.approached > figures.visitors) return 'approached_over_visitors';
  if (figures.browsing > figures.visitors) return 'browsing_over_visitors';
  return null;
}

export type FunnelDay = {
  /** The newest figures of the day, null when the DA has not entered any. */
  current:
    | (Omit<TrafficFigures, 'browsing'> & {
        /** Null when the question was not asked that day (history). */
        browsing: number | null;
        storeUriageTransactions: number | null;
      })
    | null;
  /** Uriage purchases in the DA's sales log, not voided. */
  uriageTransactions: number;
};

export type Funnel = {
  visitors: number;
  approached: number;
  /** Null when no reported day has the figure at all. */
  browsing: number | null;
  bought: number;
  approachRate: number | null;
  browsingRate: number | null;
  buyingRate: number | null;
  daysReported: number;
  daysMissing: number;
  /** Reported days on which the aisle count was not asked (history); they are left out of its rate. */
  daysBrowsingNotAvailable: number;
};

/** Percentage with one decimal; null when there is nothing to divide by. */
export function rate(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

/**
 * Adds up work days into one funnel: visitors, approached, looked around, bought. Days without
 * numbers do not count towards the visitors (they would make the rates look worse than the
 * truth), but their number is reported so the gap is visible. Purchases are counted only on days
 * that have numbers, so every step of the funnel covers the same days.
 */
export function buildFunnel(days: readonly FunnelDay[]): Funnel {
  let visitors = 0;
  let approached = 0;
  let browsing = 0;
  // the visitors of the days that have an aisle count: the rate must compare like with like
  let visitorsWithAisle = 0;
  let daysWithAisle = 0;
  let bought = 0;
  let daysReported = 0;
  for (const day of days) {
    if (!day.current) continue;
    daysReported += 1;
    visitors += day.current.visitors;
    approached += day.current.approached;
    if (day.current.browsing !== null) {
      browsing += day.current.browsing;
      visitorsWithAisle += day.current.visitors;
      daysWithAisle += 1;
    }
    bought += day.uriageTransactions;
  }
  return {
    visitors,
    approached,
    browsing: daysWithAisle > 0 ? browsing : null,
    bought,
    approachRate: rate(approached, visitors),
    browsingRate: rate(browsing, visitorsWithAisle),
    buyingRate: rate(bought, visitors),
    daysReported,
    daysMissing: days.length - daysReported,
    daysBrowsingNotAvailable: daysReported - daysWithAisle,
  };
}

export type StockWatchStatus = 'RESTOCK' | 'LOW' | 'OK' | 'STALE' | 'NONE';

/**
 * How a shop looks on the Manager's watch list, from its newest stock visit:
 *   RESTOCK  the supervisor advised restocking (the green light to go back to Guardian);
 *   LOW      at least one product is at or below the low level;
 *   STALE    the newest visit is older than the limit, so the picture may be out of date;
 *   NONE     never visited;
 *   OK       counted lately and nothing is low.
 * Restock wins over low, and either of them wins over stale: a shop that is running out matters
 * more than the age of the count.
 */
export function stockWatchStatus(
  visit: { restockAdvised: boolean; lowCount: number } | null,
  daysSince: number | null,
  staleDays: number,
): StockWatchStatus {
  if (!visit) return 'NONE';
  if (visit.restockAdvised) return 'RESTOCK';
  if (visit.lowCount > 0) return 'LOW';
  if (daysSince !== null && daysSince > staleDays) return 'STALE';
  return 'OK';
}

/** A shelf count is low when it is at or below the level. */
export function isLowStock(qty: number, lowLevel: number): boolean {
  return qty <= lowLevel;
}

/** Whole days between two business dates, never negative. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}
