/** API contracts for the Manager and SPV dashboard: analytics, live panel, anomalies. */
import { z } from 'zod';
import { ANOMALY_KINDS, ANOMALY_STATUSES } from '@/domain/enums';
import { dateText, iso, monthText, pageQuery, uuid } from './api-schemas';

// ---- filters
export const analyticsQuery = z.object({
  from: dateText(),
  to: dateText(),
  regionId: uuid().optional(),
  outletId: uuid().optional(),
  baId: uuid().optional(),
});
export type AnalyticsQuery = z.infer<typeof analyticsQuery>;

export const productRankingQuery = analyticsQuery.extend({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  /** When set, ranks only this outlet's sales (the "per outlet" view). */
  forOutletId: uuid().optional(),
});
export const trendQuery = analyticsQuery.extend({
  grain: z.enum(['day', 'week', 'month']).default('day'),
});

// ---- results
export const monthStatusDto = z.object({
  month: monthText(),
  /** FINAL once a Guardian report for the month was imported and reconciled. */
  status: z.enum(['FINAL', 'SEMENTARA']),
});

export const overviewDto = z.object({
  units: z.number().int(),
  transactions: z.number().int(),
  unitsPerTransaction: z.number(),
  activeBas: z.number().int(),
  activeDays: z.number().int(),
  unitsPerActiveDay: z.number(),
  /** The same measures for the period of equal length just before this one. */
  previous: z.object({
    units: z.number().int(),
    transactions: z.number().int(),
    activeDays: z.number().int(),
  }),
  months: z.array(monthStatusDto),
});
export type OverviewDto = z.infer<typeof overviewDto>;

export const baRankDto = z.object({
  baId: uuid(),
  baName: z.string(),
  regionName: z.string().nullable(),
  units: z.number().int(),
  transactions: z.number().int(),
  activeDays: z.number().int(),
  unitsPerActiveDay: z.number(),
});
export type BaRankDto = z.infer<typeof baRankDto>;

export const outletRankDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  units: z.number().int(),
  transactions: z.number().int(),
  activeDays: z.number().int(),
});
export type OutletRankDto = z.infer<typeof outletRankDto>;

export const regionRankDto = z.object({
  regionId: uuid(),
  regionName: z.string(),
  units: z.number().int(),
  transactions: z.number().int(),
  activeBas: z.number().int(),
});
export type RegionRankDto = z.infer<typeof regionRankDto>;

export const productRankDto = z.object({
  productId: uuid(),
  productName: z.string(),
  range: z.string(),
  units: z.number().int(),
});
export type ProductRankDto = z.infer<typeof productRankDto>;

export const monthlyAverageDto = z.object({
  month: monthText(),
  units: z.number().int(),
  activeDays: z.number().int(),
  unitsPerActiveDay: z.number(),
});
export type MonthlyAverageDto = z.infer<typeof monthlyAverageDto>;

export const trendPointDto = z.object({
  /** First day of the day, week (Monday) or month the point covers. */
  // the Monday of the first week of year 2000 is in 1999, so this is looser than dateText()
  bucket: z.string().regex(/^(19|20)\d{2}-\d{2}-\d{2}$/),
  units: z.number().int(),
  transactions: z.number().int(),
});
export type TrendPointDto = z.infer<typeof trendPointDto>;

export const liveDto = z.object({
  businessDate: dateText(),
  totalUnits: z.number().int(),
  totalTransactions: z.number().int(),
  shifts: z.array(
    z.object({
      shiftId: uuid(),
      baId: uuid(),
      baName: z.string(),
      outletName: z.string(),
      status: z.enum(['OPEN', 'CLOSED']),
      openedAt: iso(),
      units: z.number().int(),
      transactions: z.number().int(),
    }),
  ),
  recent: z.array(
    z.object({
      saleId: uuid(),
      at: iso(),
      baName: z.string(),
      outletName: z.string(),
      units: z.number().int(),
      summary: z.string(),
    }),
  ),
  /** Unread flags waiting for a look, for the badge. */
  newAnomalies: z.number().int(),
});
export type LiveDto = z.infer<typeof liveDto>;

// ---- anomalies
export const anomalyDto = z.object({
  id: uuid(),
  kind: z.enum(ANOMALY_KINDS),
  baId: uuid(),
  baName: z.string(),
  outletId: uuid().nullable(),
  outletName: z.string().nullable(),
  businessDate: dateText(),
  detail: z.record(z.string(), z.unknown()),
  status: z.enum(ANOMALY_STATUSES),
  seenByName: z.string().nullable(),
  seenAt: iso().nullable(),
  createdAt: iso(),
});
export type AnomalyDto = z.infer<typeof anomalyDto>;

export const anomalyListQuery = pageQuery.extend({
  status: z.enum(ANOMALY_STATUSES).optional(),
  kind: z.enum(ANOMALY_KINDS).optional(),
  baId: uuid().optional(),
  from: dateText().optional(),
  to: dateText().optional(),
});
/** BARU is how a mark is undone (the toast after ignoring a flag offers it). */
export const markAnomalyBody = z.object({ status: z.enum(['BARU', 'DILIHAT', 'ABAIKAN']) });
export const anomalySummaryDto = z.object({
  newCount: z.number().int(),
  byKind: z.record(z.string(), z.number().int()),
});
