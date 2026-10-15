/**
 * The analytics definitions of spec 4.10 as pure integer functions, so the SQL in
 * `src/server/services/analytics.ts` and the screens share one statement of each rule.
 * Ratios are basis points (10000 = 100 percent); nothing here is a float.
 */
import { roundDivHalfUp } from './money';

/** Days of the trailing window used for the average daily units and the days of cover. */
export const COVER_WINDOW_DAYS = 14;
/** The restock suggestion brings cover up to this many days. */
export const RESTOCK_TARGET_DAYS = 10;

/** Average basket = net revenue / number of non voided sales (whole rupiah, half up). */
export function averageBasket(netRevenue: number, orders: number): number {
  if (orders <= 0) return 0;
  return roundDivHalfUp(BigInt(Math.max(0, netRevenue)), orders);
}

/** Discount ratio = total discount / gross subtotal, in basis points. */
export function discountRatioBps(discount: number, gross: number): number {
  if (gross <= 0) return 0;
  return roundDivHalfUp(BigInt(Math.max(0, discount)) * 10_000n, gross);
}

/** Sell-through = units sold / (units sold + units on hand at period end), in basis points. */
export function sellThroughBps(unitsSold: number, onHandAtEnd: number): number {
  const sold = Math.max(0, unitsSold);
  const total = sold + Math.max(0, onHandAtEnd);
  if (total === 0) return 0;
  return roundDivHalfUp(BigInt(sold) * 10_000n, total);
}

/**
 * Days of cover in tenths of a day, or null for "infinite" (no sales in the window):
 * on hand / (units sold in the window / 14).
 */
export function daysOfCoverTenths(onHand: number, unitsInWindow: number): number | null {
  if (unitsInWindow <= 0) return null;
  return roundDivHalfUp(
    BigInt(Math.max(0, onHand)) * BigInt(COVER_WINDOW_DAYS) * 10n,
    unitsInWindow,
  );
}

/** Exact test "days of cover is below `days`", without rounding: onHand / (u / 14) < days. */
export function coverBelow(onHand: number, unitsInWindow: number, days: number): boolean {
  if (unitsInWindow <= 0) return false;
  return onHand * COVER_WINDOW_DAYS < days * unitsInWindow;
}

export type RestockInput = {
  onHand: number;
  unitsInWindow: number;
  lowStockThreshold: number;
  coverThresholdDays: number;
};

/**
 * Restock suggestion (4.10): needed when the days of cover are below the threshold or the stock is
 * at or below the low stock threshold; the quantity brings cover to 10 days, at least 1.
 * Returns null when no restock is suggested.
 */
export function restockSuggestion(input: RestockInput): number | null {
  const low = input.onHand <= input.lowStockThreshold;
  const thin = coverBelow(input.onHand, input.unitsInWindow, input.coverThresholdDays);
  if (!low && !thin) return null;
  // units for 10 days: ceil(units / 14 * 10)
  const wanted = Math.ceil((input.unitsInWindow * RESTOCK_TARGET_DAYS) / COVER_WINDOW_DAYS);
  return Math.max(1, wanted - Math.max(0, input.onHand));
}

/** Period in business dates, inclusive on both ends, and the equal period just before it. */
export type DateRange = { from: string; to: string };

export function previousRange(range: DateRange): DateRange {
  const day = 86_400_000;
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const days = (to - from) / day + 1; // UTC midnights: an exact whole number
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(from - days * day), to: iso(from - day) };
}
