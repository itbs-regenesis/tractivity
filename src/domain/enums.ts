/**
 * Closed sets of values shared by the database CHECK constraints, Zod schemas and the UI. The
 * database stores them as text with a CHECK (not a Postgres enum) so adding a value is a plain
 * migration instead of an ALTER TYPE.
 */

export const USER_ROLES = ['sales', 'spv'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = ['completed', 'voided'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PROMOTION_TYPES = [
  'PERCENT_OFF',
  'AMOUNT_OFF_PER_UNIT',
  'FIXED_UNIT_PRICE',
  'TIERED_QTY',
  'BUY_X_GET_Y',
  'BUNDLE_PRICE',
  'BASKET_PERCENT',
  'BASKET_AMOUNT',
  'GIFT_WITH_PURCHASE',
] as const;
export type PromotionType = (typeof PROMOTION_TYPES)[number];

export const PROMOTION_STATUSES = ['draft', 'active', 'paused', 'expired'] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

export const STACKING_MODES = ['EXCLUSIVE', 'STACKABLE'] as const;
export type StackingMode = (typeof STACKING_MODES)[number];

export const PROMOTION_SCOPES = ['line', 'basket', 'gift'] as const;
export type PromotionScope = (typeof PROMOTION_SCOPES)[number];

export const PROMOTION_PRODUCT_ROLES = ['eligible', 'reward', 'bundle_item'] as const;
export type PromotionProductRole = (typeof PROMOTION_PRODUCT_ROLES)[number];

export const REQUEST_TYPES = ['restock', 'adjustment', 'void', 'return'] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const REQUEST_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'received',
  'cancelled',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Adjustment reasons (4.7). Display labels live in the i18n dictionary. */
export const ADJUSTMENT_REASONS = [
  'rusak',
  'kedaluwarsa',
  'hilang',
  'salah hitung',
  'lainnya',
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export const RETURN_CONDITIONS = ['resalable', 'damaged'] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];

/** ISO weekday numbers used by promotions.days_of_week: 1 = Monday ... 7 = Sunday. */
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
