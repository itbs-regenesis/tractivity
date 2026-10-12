/**
 * The promotion engine (spec 4.5). Pure and deterministic: the same input always gives the same
 * output, on the server (authoritative) and in the browser (preview). All money is integer
 * rupiah; percentages are parsed into basis points and rounded half up per rupiah.
 *
 * Resolution order, implemented exactly as written in docs/PROMO_ENGINE.md:
 *  1. keep promotions that are running for this outlet and moment;
 *  2. BUY_X_GET_Y and BUNDLE_PRICE claim units first, in priority order;
 *  3. line promotions on each line's unclaimed units: the best EXCLUSIVE one, then STACKABLE ones;
 *  4. basket promotions on the subtotal after line discounts: the best EXCLUSIVE, then STACKABLE;
 *  5. gifts, last, if the gift is in stock;
 *  6. caps and the no negative rule hold throughout; basket discounts are split by largest remainder.
 */
import { businessDateOf, isoWeekday } from '../dates';
import { allocateLargestRemainder, clampDiscount, parsePercent, percentOf } from '../money';
import type {
  AppliedPromotion,
  CartLine,
  Explanation,
  GiftLine,
  PricedLine,
  PricingInput,
  PricingResult,
  Promotion,
  SkippedPromotion,
} from './types';

type PromotionOf<T extends Promotion['type']> = Extract<Promotion, { type: T }>;

type LineState = {
  line: CartLine;
  /** Units not claimed by a BUY_X_GET_Y or BUNDLE_PRICE promotion. */
  remaining: number;
  /** Discount on claimed units. */
  claimedDiscount: number;
  /** Discount on the remaining units from line promotions. */
  remainingDiscount: number;
  basketAlloc: number;
  applied: Map<string, { promotion: Promotion; amount: number; units: number }>;
};

const LINE_TYPES = [
  'PERCENT_OFF',
  'AMOUNT_OFF_PER_UNIT',
  'FIXED_UNIT_PRICE',
  'TIERED_QTY',
] as const;
const BASKET_TYPES = ['BASKET_PERCENT', 'BASKET_AMOUNT'] as const;

/** Lower priority number first, then older, then id (so ties never depend on input order). */
function byRank(a: Promotion, b: Promotion): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const time = a.createdAt.getTime() - b.createdAt.getTime();
  if (time !== 0) return time;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function isRunning(promotion: Promotion, input: PricingInput): boolean {
  if (promotion.status !== 'active') return false;
  const at = input.at.getTime();
  if (at < promotion.startsAt.getTime() || at >= promotion.endsAt.getTime()) return false;
  if (promotion.outletIds && !promotion.outletIds.includes(input.outletId)) return false;
  if (
    promotion.daysOfWeek &&
    !promotion.daysOfWeek.includes(isoWeekday(businessDateOf(input.at)))
  ) {
    return false;
  }
  if (promotion.maxTotalUses !== null && promotion.usesCount >= promotion.maxTotalUses) {
    return false;
  }
  return true;
}

function isEligible(promotion: Promotion, line: CartLine): boolean {
  const ids = promotion.eligibleProductIds;
  const categories = 'categories' in promotion.params ? promotion.params.categories : undefined;
  const hasIds = !!ids && ids.length > 0;
  const hasCategories = !!categories && categories.length > 0;
  if (!hasIds && !hasCategories) return true;
  if (hasIds && ids.includes(line.productId)) return true;
  return hasCategories && line.category !== null && categories.includes(line.category);
}

function record(state: LineState, promotion: Promotion, amount: number, units: number): void {
  const entry = state.applied.get(promotion.id) ?? { promotion, amount: 0, units: 0 };
  entry.amount += amount;
  entry.units += units;
  state.applied.set(promotion.id, entry);
}

/** Step 2a: BUY_X_GET_Y. */
function claimBuyXGetY(promotion: PromotionOf<'BUY_X_GET_Y'>, states: LineState[]): void {
  const { buyQty, getQty, rewardProductId, repeatable, maxSets } = promotion.params;
  const cap = repeatable ? (maxSets ?? Number.POSITIVE_INFINITY) : 1;

  if (rewardProductId) {
    const reward = states.find((s) => s.line.productId === rewardProductId);
    if (!reward) return;
    const pool = poolUnits(states.filter((s) => s !== reward && isEligible(promotion, s.line)));
    const sets = Math.min(
      Math.floor(pool.length / buyQty),
      Math.floor(reward.remaining / getQty),
      cap,
    );
    if (sets < 1) return;
    for (const unit of pool.slice(0, sets * buyQty)) unit.state.remaining -= 1;
    const free = sets * getQty;
    reward.remaining -= free;
    const amount = free * reward.line.unitPrice;
    reward.claimedDiscount += amount;
    record(reward, promotion, amount, free);
    return;
  }

  const pool = poolUnits(states.filter((s) => isEligible(promotion, s.line)));
  const sets = Math.min(Math.floor(pool.length / (buyQty + getQty)), cap);
  if (sets < 1) return;
  const claimed = pool.slice(0, sets * (buyQty + getQty));
  for (const unit of claimed) unit.state.remaining -= 1;
  // the cheapest claimed units are the free ones (the pool is sorted most expensive first)
  for (const unit of claimed.slice(claimed.length - sets * getQty)) {
    unit.state.claimedDiscount += unit.price;
    record(unit.state, promotion, unit.price, 1);
  }
}

/** Unclaimed units, most expensive first; ties by cart order so the result is stable. */
function poolUnits(states: LineState[]): Array<{ state: LineState; price: number; order: number }> {
  const units: Array<{ state: LineState; price: number; order: number }> = [];
  states.forEach((state, order) => {
    for (let i = 0; i < state.remaining; i += 1) {
      units.push({ state, price: state.line.unitPrice, order });
    }
  });
  return units.sort((a, b) => b.price - a.price || a.order - b.order);
}

/** Step 2b: BUNDLE_PRICE. */
function claimBundle(promotion: PromotionOf<'BUNDLE_PRICE'>, states: LineState[]): void {
  const { items, bundlePrice, repeatable, maxSets } = promotion.params;
  const parts = items.map((item) => ({
    item,
    state: states.find((s) => s.line.productId === item.productId),
  }));
  if (parts.some((p) => !p.state)) return;

  const cap = repeatable ? (maxSets ?? Number.POSITIVE_INFINITY) : 1;
  let sets = cap;
  let perSetValue = 0;
  for (const { item, state } of parts) {
    if (!state) return;
    sets = Math.min(sets, Math.floor(state.remaining / item.qty));
    perSetValue += state.line.unitPrice * item.qty;
  }
  const perSetDiscount = perSetValue - bundlePrice;
  if (sets < 1 || perSetDiscount <= 0) return;

  const total = sets * perSetDiscount;
  const weights = parts.map(({ item, state }) =>
    state ? state.line.unitPrice * item.qty * sets : 0,
  );
  const shares = allocateLargestRemainder(total, weights);
  parts.forEach(({ item, state }, index) => {
    if (!state) return;
    const units = item.qty * sets;
    state.remaining -= units;
    const share = shares[index] ?? 0;
    state.claimedDiscount += share;
    record(state, promotion, share, units);
  });
}

/** What a line promotion would take off a line's unclaimed units, given what is already off. */
function lineDiscountFor(
  promotion: PromotionOf<(typeof LINE_TYPES)[number]>,
  state: LineState,
  tierQty: number,
  exclusiveStep: boolean,
): number {
  const { unitPrice } = state.line;
  const units = state.remaining;
  if (units < 1) return 0;
  // Exclusive candidates are compared on the undiscounted price; stackable ones apply to what is left.
  const base = exclusiveStep ? unitPrice * units : unitPrice * units - state.remainingDiscount;
  if (base <= 0) return 0;

  switch (promotion.type) {
    case 'PERCENT_OFF':
      return percentOf(base, parsePercent(promotion.params.percent));
    case 'AMOUNT_OFF_PER_UNIT':
      return clampDiscount(promotion.params.amount * units, base);
    case 'FIXED_UNIT_PRICE':
      return clampDiscount(base - promotion.params.unitPrice * units, base);
    case 'TIERED_QTY': {
      let best: (typeof promotion.params.tiers)[number] | null = null;
      for (const tier of promotion.params.tiers) {
        if (tier.minQty <= tierQty && (!best || tier.minQty > best.minQty)) best = tier;
      }
      if (!best) return 0;
      return 'percent' in best
        ? percentOf(base, parsePercent(best.percent))
        : clampDiscount(best.amountPerUnit * units, base);
    }
  }
}

function applyLinePromotions(
  promotions: Array<PromotionOf<(typeof LINE_TYPES)[number]>>,
  states: LineState[],
): void {
  // The tier of a TIERED_QTY promotion is decided once, on the units still free after step 2.
  const tierQty = new Map<string, number>();
  for (const promotion of promotions) {
    if (promotion.type !== 'TIERED_QTY') continue;
    tierQty.set(
      promotion.id,
      states.filter((s) => isEligible(promotion, s.line)).reduce((sum, s) => sum + s.remaining, 0),
    );
  }
  const exclusive = promotions.filter((p) => p.stacking === 'EXCLUSIVE');
  const stackable = promotions.filter((p) => p.stacking === 'STACKABLE');

  for (const state of states) {
    if (state.remaining < 1) continue;
    let best: { promotion: (typeof exclusive)[number]; amount: number } | null = null;
    for (const promotion of exclusive) {
      if (!isEligible(promotion, state.line)) continue;
      const amount = lineDiscountFor(promotion, state, tierQty.get(promotion.id) ?? 0, true);
      if (amount > 0 && (!best || amount > best.amount)) best = { promotion, amount };
      // `exclusive` is already in rank order, so on equal amounts the earlier one is kept.
    }
    if (best) {
      state.remainingDiscount += best.amount;
      record(state, best.promotion, best.amount, state.remaining);
    }
    for (const promotion of stackable) {
      if (!isEligible(promotion, state.line)) continue;
      const amount = lineDiscountFor(promotion, state, tierQty.get(promotion.id) ?? 0, false);
      if (amount <= 0) continue;
      state.remainingDiscount += amount;
      record(state, promotion, amount, state.remaining);
    }
  }
}

function basketDiscountFor(
  promotion: PromotionOf<(typeof BASKET_TYPES)[number]>,
  running: number,
): number {
  if (promotion.type === 'BASKET_AMOUNT') return clampDiscount(promotion.params.amount, running);
  const raw = percentOf(running, parsePercent(promotion.params.percent));
  const cap = promotion.params.maxDiscount;
  return clampDiscount(cap === null || cap === undefined ? raw : Math.min(raw, cap), running);
}

export function priceCart(input: PricingInput): PricingResult {
  const running = [...input.promotions].filter((p) => isRunning(p, input)).sort(byRank);
  const states: LineState[] = input.lines.map((line) => ({
    line,
    remaining: line.qty,
    claimedDiscount: 0,
    remainingDiscount: 0,
    basketAlloc: 0,
    applied: new Map(),
  }));

  // Step 2: claims, in priority order across both types.
  for (const promotion of running) {
    if (promotion.type === 'BUY_X_GET_Y') claimBuyXGetY(promotion, states);
    else if (promotion.type === 'BUNDLE_PRICE') claimBundle(promotion, states);
  }

  // Step 3: line promotions.
  applyLinePromotions(
    running.filter((p): p is PromotionOf<(typeof LINE_TYPES)[number]> =>
      (LINE_TYPES as readonly string[]).includes(p.type),
    ),
    states,
  );

  // What each line still has left, after line promotions and any basket share already taken.
  const lineNet = () =>
    states.map(
      (s) =>
        s.line.unitPrice * s.line.qty - s.claimedDiscount - s.remainingDiscount - s.basketAlloc,
    );
  const afterLines = lineNet().reduce((sum, value) => sum + value, 0);

  // Step 4: basket promotions.
  const basket: AppliedPromotion[] = [];
  const basketPromotions = running.filter((p): p is PromotionOf<(typeof BASKET_TYPES)[number]> =>
    (BASKET_TYPES as readonly string[]).includes(p.type),
  );
  const basketEligible = basketPromotions.filter(
    (p) => afterLines >= p.params.minSubtotal && afterLines > 0,
  );
  let remainingBasket = afterLines;
  const applyBasket = (promotion: PromotionOf<(typeof BASKET_TYPES)[number]>, amount: number) => {
    if (amount <= 0) return;
    const weights = lineNet();
    const shares = allocateLargestRemainder(amount, weights);
    states.forEach((state, index) => {
      state.basketAlloc += shares[index] ?? 0;
    });
    remainingBasket -= amount;
    basket.push({ promotionId: promotion.id, name: promotion.name, type: promotion.type, amount });
  };
  let bestBasket: { promotion: (typeof basketEligible)[number]; amount: number } | null = null;
  for (const promotion of basketEligible.filter((p) => p.stacking === 'EXCLUSIVE')) {
    const amount = basketDiscountFor(promotion, afterLines);
    if (amount > 0 && (!bestBasket || amount > bestBasket.amount))
      bestBasket = { promotion, amount };
  }
  if (bestBasket) applyBasket(bestBasket.promotion, bestBasket.amount);
  for (const promotion of basketEligible.filter((p) => p.stacking === 'STACKABLE')) {
    applyBasket(promotion, basketDiscountFor(promotion, remainingBasket));
  }

  // Step 5: gifts.
  const gifts: GiftLine[] = [];
  const skipped: SkippedPromotion[] = [];
  const stock = { ...input.giftStock };
  for (const promotion of running) {
    if (promotion.type !== 'GIFT_WITH_PURCHASE') continue;
    const { giftProductId, giftQty, minSubtotal, requiredProductId } = promotion.params;
    if (states.length === 0) continue;
    if (minSubtotal !== undefined && remainingBasket < minSubtotal) continue;
    if (requiredProductId && !states.some((s) => s.line.productId === requiredProductId)) continue;
    const info = input.giftProducts[giftProductId] ?? { skuCode: '', name: '' };
    if ((stock[giftProductId] ?? 0) < giftQty) {
      skipped.push({
        promotionId: promotion.id,
        name: promotion.name,
        reason: 'GIFT_OUT_OF_STOCK',
        productId: giftProductId,
      });
      continue;
    }
    stock[giftProductId] = (stock[giftProductId] ?? 0) - giftQty;
    gifts.push({
      promotionId: promotion.id,
      promotionName: promotion.name,
      productId: giftProductId,
      skuCode: info.skuCode,
      name: info.name,
      qty: giftQty,
    });
  }

  // Step 7: output.
  const lines: PricedLine[] = states.map((state) => {
    const subtotal = state.line.unitPrice * state.line.qty;
    const lineDiscount = state.claimedDiscount + state.remainingDiscount;
    return {
      productId: state.line.productId,
      skuCode: state.line.skuCode,
      name: state.line.name,
      qty: state.line.qty,
      unitPrice: state.line.unitPrice,
      subtotal,
      lineDiscount,
      basketDiscountAlloc: state.basketAlloc,
      total: subtotal - lineDiscount - state.basketAlloc,
      applied: [...state.applied.values()]
        .filter((entry) => entry.amount > 0)
        .map(({ promotion, amount, units }) => ({
          promotionId: promotion.id,
          name: promotion.name,
          type: promotion.type,
          amount,
          units,
        })),
    };
  });

  const explanations: Explanation[] = [];
  for (const line of lines) {
    for (const entry of line.applied) {
      explanations.push({
        kind: 'line',
        promotionId: entry.promotionId,
        name: entry.name,
        amount: entry.amount,
        productName: line.name,
        units: entry.units ?? 0,
      });
    }
  }
  for (const entry of basket) {
    explanations.push({
      kind: 'basket',
      promotionId: entry.promotionId,
      name: entry.name,
      amount: entry.amount,
    });
  }
  for (const gift of gifts) {
    explanations.push({
      kind: 'gift',
      promotionId: gift.promotionId,
      name: gift.promotionName,
      qty: gift.qty,
      productName: gift.name,
    });
  }
  for (const skip of skipped) {
    explanations.push({
      kind: 'gift_skipped',
      promotionId: skip.promotionId,
      name: skip.name,
      productName: input.giftProducts[skip.productId]?.name ?? '',
    });
  }

  const grossSubtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const discountTotal = lines.reduce(
    (sum, line) => sum + line.lineDiscount + line.basketDiscountAlloc,
    0,
  );
  return {
    lines,
    basket,
    gifts,
    skipped,
    explanations,
    grossSubtotal,
    discountTotal,
    grandTotal: grossSubtotal - discountTotal,
  };
}
