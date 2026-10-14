/**
 * API contracts for targets and the BA home (Phase 5). Same rules as the other api-schemas files.
 */
import { z } from 'zod';
import { PACE_STATUSES } from '@/domain/targets';

const id = () => z.uuid();
const month = () => z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const count = () => z.number().int();

export const monthQuery = z.object({ month: month().optional() });

export const paceDto = z.object({
  status: z.enum(PACE_STATUSES),
  attainmentBps: count(),
  projectedBps: count(),
  elapsedBps: count(),
  projected: count(),
  requiredPerDay: count(),
  daysLeft: count(),
});

export const metricDto = z.object({
  target: count(),
  achieved: count(),
  /** Revenue only: before discounts and returns. Quantity repeats `achieved`. */
  gross: count(),
  pace: paceDto,
});

export const skuTargetDto = z.object({
  productId: id(),
  skuCode: z.string(),
  name: z.string(),
  qtyTarget: count(),
  revenueTarget: count().nullable(),
  qtyAchieved: count(),
  revenueAchieved: count(),
  qtyRemaining: count(),
  pace: paceDto,
});

export const targetSummaryDto = z.object({
  month: month(),
  /** False when no target was filled in for this BA and month ("target belum diisi"). */
  set: z.boolean(),
  revenue: metricDto,
  qty: metricDto,
  orders: count(),
  skus: z.array(skuTargetDto),
});

export const targetRowDto = targetSummaryDto.extend({
  userId: id(),
  username: z.string(),
  fullName: z.string(),
});

export const targetsListDto = z.object({
  month: month(),
  today: z.string(),
  rows: z.array(targetRowDto),
});

export const saveTargetsBody = z.object({
  month: month(),
  rows: z
    .array(
      z.object({
        userId: id(),
        revenueTarget: z.number().int().min(0).max(100_000_000_000),
        qtyTarget: z.number().int().min(0).max(1_000_000),
        items: z
          .array(
            z.object({
              productId: id(),
              qtyTarget: z.number().int().min(0).max(1_000_000),
              revenueTarget: z.number().int().min(0).max(100_000_000_000).nullable(),
            }),
          )
          .max(200)
          .default([]),
      }),
    )
    .min(1)
    .max(100),
});

export const saveTargetsResultDto = z.object({ month: month(), saved: count() });

export const copyTargetsBody = z.object({
  fromMonth: month(),
  toMonth: month(),
  /** Replace targets that already exist in the destination month. */
  overwrite: z.boolean().default(false),
});
export const copyTargetsResultDto = z.object({ copied: count(), skipped: count() });

export const homeDto = z.object({
  today: z.object({
    date: z.string(),
    revenue: count(),
    qty: count(),
    orders: count(),
  }),
  outletName: z.string(),
  target: targetSummaryDto,
  lowStock: z.array(
    z.object({ productId: id(), skuCode: z.string(), name: z.string(), onHand: count() }),
  ),
  lowStockThreshold: count(),
  pendingRequests: count(),
  /** Approved restocks waiting for "Terima barang". */
  toReceive: count(),
  unreadNotifications: count(),
});

export type PaceDto = z.infer<typeof paceDto>;
export type MetricDto = z.infer<typeof metricDto>;
export type SkuTargetDto = z.infer<typeof skuTargetDto>;
export type TargetSummaryDto = z.infer<typeof targetSummaryDto>;
export type TargetRowDto = z.infer<typeof targetRowDto>;
export type HomeDto = z.infer<typeof homeDto>;
