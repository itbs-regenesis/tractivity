/**
 * API contracts for the supervisor's working tools of Revision 4 (D139 to D141): deliveries and
 * transfers of stock, the visit plan with its alerts, and the scorecard trend.
 */
import { z } from 'zod';
import { MOVEMENT_KINDS } from '@/domain/stock-movement';
import { dateText, iso, uuid } from './api-schemas';

// ---- deliveries and transfers
export const movementLine = z.object({
  productId: uuid(),
  qty: z.number().int().min(1).max(100000),
});
export const movementBody = z
  .object({
    clientUuid: uuid(),
    kind: z.enum(MOVEMENT_KINDS),
    /** Only for a transfer: the store the units leave. */
    fromOutletId: uuid().optional(),
    toOutletId: uuid(),
    clientTime: iso().optional(),
    note: z.string().trim().max(300).optional(),
    items: z.array(movementLine).min(1).max(50),
  })
  .refine((b) => (b.kind === 'TRANSFER' ? Boolean(b.fromOutletId) : !b.fromOutletId), {
    path: ['fromOutletId'],
    message: 'required_for_transfer_only',
  })
  .refine((b) => b.kind !== 'TRANSFER' || b.fromOutletId !== b.toOutletId, {
    path: ['toOutletId'],
    message: 'same_store',
  });
export type MovementBody = z.infer<typeof movementBody>;

export const movementDto = z.object({
  id: uuid(),
  kind: z.enum(MOVEMENT_KINDS),
  fromOutletId: uuid().nullable(),
  fromOutletName: z.string().nullable(),
  toOutletId: uuid(),
  toOutletName: z.string(),
  productId: uuid(),
  productName: z.string(),
  qty: z.number().int(),
  note: z.string().nullable(),
  recordedByName: z.string(),
  occurredAt: iso(),
  recordedAt: iso(),
});
export type MovementDto = z.infer<typeof movementDto>;
export const movementListQuery = z.object({
  outletId: uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const movementListDto = z.object({ items: z.array(movementDto) });
export type MovementListDto = z.infer<typeof movementListDto>;

// ---- the visit plan and its alerts
export const ALERT_KINDS = ['OUT_OF_STOCK', 'NO_STOCK_VISIT', 'NO_SCORECARD'] as const;
export const visitStoreDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  classCode: z.string().nullable(),
  outCount: z.number().int(),
  lowCount: z.number().int(),
  lastStockVisitAt: iso().nullable(),
  lastScorecardAt: iso().nullable(),
  lastScorePercent: z.number().nullable(),
  /** Days since the supervisor counted the shelf or filled a scorecard; null when never. */
  daysSinceStockVisit: z.number().int().nullable(),
  daysSinceScorecard: z.number().int().nullable(),
  alerts: z.array(z.enum(ALERT_KINDS)),
});
export type VisitStoreDto = z.infer<typeof visitStoreDto>;
export const visitPlanDto = z.object({
  generatedAt: iso(),
  stockVisitDays: z.number().int(),
  scorecardDays: z.number().int(),
  stores: z.array(visitStoreDto),
});
export type VisitPlanDto = z.infer<typeof visitPlanDto>;
export const visitPlanQuery = z.object({ regionId: uuid().optional() });

// ---- the scorecard trend
export const scorecardTrendDto = z.object({
  points: z.array(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      averagePercent: z.number().nullable(),
      cards: z.number().int(),
      stores: z.number().int(),
    }),
  ),
});
export type ScorecardTrendDto = z.infer<typeof scorecardTrendDto>;
export const scorecardTrendQuery = z.object({
  regionId: uuid().optional(),
  outletId: uuid().optional(),
  months: z.coerce.number().int().min(1).max(24).default(12),
});

// ---- backups the Superadmin may download
export const backupParams = z.object({ name: z.string().regex(/^[A-Za-z0-9._-]{1,120}$/) });
export const dateRangeQuery = z.object({ from: dateText().optional(), to: dateText().optional() });

// ---- insights for the dashboards (Revision 6)
const monthText = () => z.string().regex(/^\d{4}-\d{2}$/);
export const insightsDto = z.object({
  months: z.number().int(),
  scorecard: z.object({
    byMonth: z.array(
      z.object({
        month: monthText(),
        averagePercent: z.number().nullable(),
        cards: z.number().int(),
        stores: z.number().int(),
      }),
    ),
    byRegion: z.array(
      z.object({
        regionId: uuid(),
        regionName: z.string(),
        points: z.array(z.object({ month: monthText(), averagePercent: z.number().nullable() })),
        latestPercent: z.number().nullable(),
      }),
    ),
    questions: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        yes: z.number().int(),
        total: z.number().int(),
        percent: z.number().nullable(),
      }),
    ),
    stores: z.array(
      z.object({
        outletId: uuid(),
        outletName: z.string(),
        regionName: z.string(),
        cards: z.number().int(),
        latestPercent: z.number().nullable(),
        previousPercent: z.number().nullable(),
        delta: z.number().nullable(),
      }),
    ),
  }),
  competitors: z.object({
    reports: z.number().int(),
    byBrand: z.array(z.object({ key: z.string(), count: z.number().int() })),
    byType: z.array(z.object({ key: z.string(), count: z.number().int() })),
    byMonth: z.array(z.object({ month: monthText(), count: z.number().int() })),
  }),
  traffic: z.object({
    reports: z.number().int(),
    visitors: z.number().int(),
    approached: z.number().int(),
    browsing: z.number().int().nullable(),
    approachedPercent: z.number().nullable(),
    browsingPercent: z.number().nullable(),
  }),
  visits: z.object({
    stores: z.number().int(),
    outOfStock: z.number().int(),
    noStockVisit: z.number().int(),
    noScorecard: z.number().int(),
    healthy: z.number().int(),
  }),
});
export type InsightsDto = z.infer<typeof insightsDto>;
export const insightsQuery = z.object({
  regionId: uuid().optional(),
  months: z.coerce.number().int().min(3).max(24).default(6),
});
