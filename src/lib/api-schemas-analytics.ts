/**
 * API contracts for the supervisor dashboard and analytics (Phase 6).
 */
import { z } from 'zod';

const id = () => z.uuid();
const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = () => z.number().int();

export const analyticsQuery = z.object({
  from: date().optional(),
  to: date().optional(),
  outletId: id().optional(),
  userId: id().optional(),
});

export const DIMENSIONS = ['outlet', 'ba', 'sku', 'day'] as const;
export const breakdownQuery = analyticsQuery.extend({ dimension: z.enum(DIMENSIONS) });

export const kpiDto = z.object({
  orders: count(),
  gross: count(),
  discount: count(),
  /** Sales after discounts, before returns. */
  salesNet: count(),
  refunds: count(),
  /** Net revenue (4.10): sales after discounts minus approved return refunds. */
  netRevenue: count(),
  units: count(),
  giftUnits: count(),
  averageBasket: count(),
  discountBps: count(),
});

export const overviewDto = z.object({
  from: date(),
  to: date(),
  previousFrom: date(),
  previousTo: date(),
  current: kpiDto,
  previous: kpiDto,
  trend: z.array(z.object({ date: date(), netRevenue: count(), units: count(), orders: count() })),
  topSkus: z.array(
    z.object({
      productId: id(),
      skuCode: z.string(),
      name: z.string(),
      units: count(),
      net: count(),
    }),
  ),
  bottomSkus: z.array(
    z.object({
      productId: id(),
      skuCode: z.string(),
      name: z.string(),
      units: count(),
      net: count(),
    }),
  ),
  leaderboard: z.array(
    z.object({
      userId: id(),
      name: z.string(),
      orders: count(),
      netRevenue: count(),
      units: count(),
    }),
  ),
});

export const breakdownRowDto = z.object({
  key: z.string(),
  label: z.string(),
  sublabel: z.string().nullable(),
  orders: count(),
  gross: count(),
  discount: count(),
  refunds: count(),
  net: count(),
  units: count(),
  /** Outlet and SKU only. */
  onHandEnd: count().nullable(),
  sellThroughBps: count().nullable(),
  /** SKU only: days of cover in tenths of a day, null when there were no sales (infinite). */
  coverTenths: count().nullable(),
});
export const breakdownDto = z.object({
  dimension: z.enum(DIMENSIONS),
  from: date(),
  to: date(),
  rows: z.array(breakdownRowDto),
});

export const heatmapDto = z.object({
  from: date(),
  to: date(),
  /** weekday 1 (Monday) to 7, hour 0 to 23, Asia/Jakarta */
  cells: z.array(z.object({ weekday: count(), hour: count(), orders: count(), net: count() })),
});

export const promoPerformanceDto = z.object({
  from: date(),
  to: date(),
  rows: z.array(
    z.object({
      promotionId: id(),
      name: z.string(),
      type: z.string(),
      status: z.string(),
      uses: count(),
      discountGiven: count(),
      revenueOfOrders: count(),
      promotedUnits: count(),
      previousPromotedUnits: count(),
    }),
  ),
});

export const stockMatrixDto = z.object({
  lowStockThreshold: count(),
  outlets: z.array(
    z.object({ id: id(), code: z.string(), name: z.string(), initialized: z.boolean() }),
  ),
  products: z.array(z.object({ id: id(), skuCode: z.string(), name: z.string() })),
  cells: z.array(z.object({ outletId: id(), productId: id(), onHand: count() })),
});

export const restockSuggestionsDto = z.object({
  coverThresholdDays: count(),
  lowStockThreshold: count(),
  items: z.array(
    z.object({
      outletId: id(),
      outletName: z.string(),
      productId: id(),
      skuCode: z.string(),
      name: z.string(),
      onHand: count(),
      unitsIn14Days: count(),
      coverTenths: count().nullable(),
      suggestedQty: count(),
    }),
  ),
});

export const ledgerQuery = z.object({
  outletId: id(),
  productId: id(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(500).optional(),
});
export const ledgerRowDto = z.object({
  id: id(),
  at: z.iso.datetime(),
  type: z.string(),
  qtyDelta: count(),
  balanceAfter: count(),
  reason: z.string().nullable(),
  refType: z.string(),
  refId: z.string().nullable(),
  byName: z.string(),
});

export const ANOMALY_KINDS = [
  'high_discount',
  'large_basket',
  'repeated_voids',
  'inactive_ba',
  'large_adjustment',
  'outlet_not_initialized',
] as const;
export const anomalyDto = z.object({
  kind: z.enum(ANOMALY_KINDS),
  subjectId: z.string(),
  subjectName: z.string(),
  /** The number that triggered it (basis points, rupiah, count or days, by kind). */
  value: count(),
  /** What it was compared with, when that makes sense. */
  baseline: count().nullable(),
  at: z.iso.datetime().nullable(),
});

export const positionDto = z.object({
  userId: id(),
  name: z.string(),
  outletId: id().nullable(),
  outletName: z.string().nullable(),
  since: z.iso.datetime().nullable(),
  lastActivityAt: z.iso.datetime().nullable(),
  /** True when the last activity is older than the idle threshold. */
  idle: z.boolean(),
});

export const feedItemDto = z.object({
  kind: z.enum(['sale', 'void', 'request']),
  at: z.iso.datetime(),
  title: z.string(),
  detail: z.string(),
  amount: count().nullable(),
});

export const liveDto = z.object({
  positions: z.array(positionDto),
  anomalies: z.array(anomalyDto),
  feed: z.array(feedItemDto),
});

export type KpiDto = z.infer<typeof kpiDto>;
export type OverviewDto = z.infer<typeof overviewDto>;
export type BreakdownRowDto = z.infer<typeof breakdownRowDto>;
export type BreakdownDto = z.infer<typeof breakdownDto>;
export type HeatmapDto = z.infer<typeof heatmapDto>;
export type PromoPerformanceDto = z.infer<typeof promoPerformanceDto>;
export type StockMatrixDto = z.infer<typeof stockMatrixDto>;
export type RestockSuggestionsDto = z.infer<typeof restockSuggestionsDto>;
export type LedgerRowDto = z.infer<typeof ledgerRowDto>;
export type AnomalyDto = z.infer<typeof anomalyDto>;
export type LiveDto = z.infer<typeof liveDto>;
