/**
 * Promotion engine types. The engine (engine.ts) is pure and deterministic: no I/O, no clock, no
 * randomness. The server calls it to price a sale (authoritative); the browser calls the same
 * code to preview the cart. Everything it needs arrives in PricingInput.
 */
import { z } from 'zod';
import type { PromotionStatus, PromotionType, StackingMode } from '../enums';

const percent = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, 'percent');
const rupiah = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const positiveInt = z.number().int().positive().max(1_000_000);

/** Narrows the products a promotion applies to, on top of the eligible SKU list. */
const scope = {
  /** Product categories that are eligible. Empty or missing together with no SKUs means all. */
  categories: z.array(z.string().min(1)).optional(),
};

export const percentOffParams = z.object({ ...scope, percent });
export const amountOffParams = z.object({ ...scope, amount: rupiah });
export const fixedPriceParams = z.object({ ...scope, unitPrice: rupiah });
export const tieredParams = z.object({
  ...scope,
  tiers: z
    .array(
      z.union([
        z.object({ minQty: positiveInt, percent }),
        z.object({ minQty: positiveInt, amountPerUnit: rupiah }),
      ]),
    )
    .min(1),
});
export const buyXGetYParams = z.object({
  ...scope,
  buyQty: positiveInt,
  getQty: positiveInt,
  /** A specific SKU given free. Missing: the cheapest eligible units are the free ones. */
  rewardProductId: z.string().uuid().nullable().optional(),
  repeatable: z.boolean().default(false),
  maxSets: positiveInt.nullable().optional(),
});
export const bundleParams = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: positiveInt })).min(1),
  bundlePrice: rupiah,
  repeatable: z.boolean().default(false),
  maxSets: positiveInt.nullable().optional(),
});
export const basketPercentParams = z.object({
  percent,
  minSubtotal: rupiah.default(0),
  maxDiscount: rupiah.nullable().optional(),
});
export const basketAmountParams = z.object({
  amount: rupiah,
  minSubtotal: rupiah.default(0),
});
export const giftParams = z.object({
  giftProductId: z.string().uuid(),
  giftQty: positiveInt.default(1),
  minSubtotal: rupiah.optional(),
  /** Gift when this SKU is in the cart. If both conditions are given, both must hold. */
  requiredProductId: z.string().uuid().nullable().optional(),
});

export const PARAMS_SCHEMAS = {
  PERCENT_OFF: percentOffParams,
  AMOUNT_OFF_PER_UNIT: amountOffParams,
  FIXED_UNIT_PRICE: fixedPriceParams,
  TIERED_QTY: tieredParams,
  BUY_X_GET_Y: buyXGetYParams,
  BUNDLE_PRICE: bundleParams,
  BASKET_PERCENT: basketPercentParams,
  BASKET_AMOUNT: basketAmountParams,
  GIFT_WITH_PURCHASE: giftParams,
} as const satisfies Record<PromotionType, z.ZodType>;

export type PromoParams = {
  [K in PromotionType]: z.output<(typeof PARAMS_SCHEMAS)[K]>;
};

type PromotionBase<T extends PromotionType> = {
  id: string;
  name: string;
  type: T;
  status: PromotionStatus;
  params: PromoParams[T];
  startsAt: Date;
  endsAt: Date;
  /** ISO weekdays 1 (Monday) to 7 (Sunday), null for every day. */
  daysOfWeek: readonly number[] | null;
  /** Outlets it applies to, null for all outlets. */
  outletIds: readonly string[] | null;
  /** Eligible SKUs, null or empty for no SKU restriction (categories may still narrow it). */
  eligibleProductIds: readonly string[] | null;
  /** Lower runs first. */
  priority: number;
  stacking: StackingMode;
  maxTotalUses: number | null;
  usesCount: number;
  createdAt: Date;
};

export type Promotion = {
  [K in PromotionType]: PromotionBase<K>;
}[PromotionType];

export type CartLine = {
  productId: string;
  skuCode: string;
  name: string;
  category: string | null;
  qty: number;
  /** Resolved unit price (outlet override or base price) in rupiah. */
  unitPrice: number;
};

export type GiftInfo = { skuCode: string; name: string };

export type PricingInput = {
  outletId: string;
  /** The moment the sale happens; decides which promotions are running. */
  at: Date;
  /** One line per product (the caller merges duplicates). */
  lines: readonly CartLine[];
  promotions: readonly Promotion[];
  /** Units a gift can still draw on, already net of what the cart itself sells. */
  giftStock: Readonly<Record<string, number>>;
  /** Names for gift products that may not be in the cart. */
  giftProducts: Readonly<Record<string, GiftInfo>>;
};

export type AppliedPromotion = {
  promotionId: string;
  name: string;
  type: PromotionType;
  amount: number;
  /** How many units of the line it touched (line scope only). */
  units?: number;
};

export type PricedLine = {
  productId: string;
  skuCode: string;
  name: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  lineDiscount: number;
  basketDiscountAlloc: number;
  total: number;
  applied: AppliedPromotion[];
};

export type GiftLine = {
  promotionId: string;
  promotionName: string;
  productId: string;
  skuCode: string;
  name: string;
  qty: number;
};

export type SkippedPromotion = {
  promotionId: string;
  name: string;
  reason: 'GIFT_OUT_OF_STOCK';
  productId: string;
};

export type Explanation =
  | {
      kind: 'line';
      promotionId: string;
      name: string;
      amount: number;
      productName: string;
      units: number;
    }
  | { kind: 'basket'; promotionId: string; name: string; amount: number }
  | { kind: 'gift'; promotionId: string; name: string; qty: number; productName: string }
  | { kind: 'gift_skipped'; promotionId: string; name: string; productName: string };

export type PricingResult = {
  lines: PricedLine[];
  basket: AppliedPromotion[];
  gifts: GiftLine[];
  skipped: SkippedPromotion[];
  explanations: Explanation[];
  grossSubtotal: number;
  discountTotal: number;
  grandTotal: number;
};
