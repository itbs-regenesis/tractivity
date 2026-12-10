/**
 * The event and promo calendar (D173). Guardian events and promotions are recorded for analysis only:
 * nothing here changes a price, a sale, a KPI or a target.
 */
export const PROMO_TYPES = [
  'DISKON',
  'BUNDLING',
  'REFERRAL',
  'WORKSHOP',
  'GWP',
  'LAINNYA',
] as const;
export type PromoType = (typeof PROMO_TYPES)[number];

/** Longest event in days: a typo in the end date must not paint half a year. */
export const MAX_EVENT_DAYS = 62;

export type EventProblem =
  | 'end_before_start'
  | 'too_long'
  | 'other_name_required'
  | 'discounts_required'
  | 'duplicate_product';

type Input = {
  startDate: string;
  endDate: string;
  promoTypes: readonly PromoType[];
  otherPromo: string | null;
  discounts: ReadonlyArray<{ productId: string; percent: number }>;
};

/** Days from start to end, both included. */
export function eventDays(startDate: string, endDate: string): number {
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000) + 1;
}

/**
 * The rules the shapes alone cannot say: the dates are in order, "Lainnya" is named, and a "Diskon"
 * event states a percentage for every product on sale (0 means no discount on that product).
 */
export function checkEvent(
  input: Input,
  activeProductIds: readonly string[],
): { field: string; problem: EventProblem } | null {
  if (input.endDate < input.startDate) return { field: 'endDate', problem: 'end_before_start' };
  if (eventDays(input.startDate, input.endDate) > MAX_EVENT_DAYS) {
    return { field: 'endDate', problem: 'too_long' };
  }
  if (input.promoTypes.includes('LAINNYA') && !input.otherPromo?.trim()) {
    return { field: 'otherPromo', problem: 'other_name_required' };
  }
  if (input.promoTypes.includes('DISKON')) {
    const given = new Set(input.discounts.map((d) => d.productId));
    if (given.size !== input.discounts.length) {
      return { field: 'discounts', problem: 'duplicate_product' };
    }
    if (activeProductIds.some((id) => !given.has(id))) {
      return { field: 'discounts', problem: 'discounts_required' };
    }
  }
  return null;
}
