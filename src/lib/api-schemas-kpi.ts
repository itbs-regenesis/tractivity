/** API contracts for KPIs, targets, non working days and the attainment views. */
import { z } from 'zod';
import { KPI_METRICS, KPI_PERIODS, TARGET_SCOPES } from '@/domain/enums';
import { dateText, iso, uuid } from './api-schemas';

const statusColor = z.enum(['red', 'yellow', 'green']);

// ---- definitions
export const kpiBody = z.object({
  name: z.string().trim().min(2).max(80),
  metric: z.enum(KPI_METRICS),
  period: z.enum(KPI_PERIODS),
  /** For unit_terjual_per_sku: exactly one of a product or a range. */
  productId: uuid().nullish(),
  productRange: z.string().trim().min(1).max(60).nullish(),
  /** First day the KPI applies. Defaults to today. */
  validFrom: dateText().optional(),
});

export const kpiPatchBody = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  metric: z.enum(KPI_METRICS).optional(),
  period: z.enum(KPI_PERIODS).optional(),
  productId: uuid().nullable().optional(),
  productRange: z.string().trim().min(1).max(60).nullable().optional(),
  /** The change applies from this day on (default today); earlier periods keep their result. */
  effectiveFrom: dateText().optional(),
  /** Needed when effectiveFrom is in the past: an explicit, audited retroactive correction. */
  retroactive: z.boolean().optional(),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const deactivateBody = z.object({
  effectiveFrom: dateText().optional(),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const targetDto = z.object({
  id: uuid(),
  seriesId: uuid(),
  scope: z.enum(TARGET_SCOPES),
  baId: uuid().nullable(),
  baName: z.string().nullable(),
  outletId: uuid().nullable(),
  outletName: z.string().nullable(),
  value: z.number(),
  weight: z.number().int(),
  capPct: z.number().int(),
  proportional: z.boolean(),
  rangeStart: dateText().nullable(),
  rangeEnd: dateText().nullable(),
  validFrom: dateText(),
  validTo: dateText().nullable(),
});
export type TargetDto = z.infer<typeof targetDto>;

export const kpiDto = z.object({
  /** The identity of the KPI across its versions. */
  seriesId: uuid(),
  /** The version shown (the one in force today, or the next one). */
  id: uuid(),
  name: z.string(),
  metric: z.enum(KPI_METRICS),
  period: z.enum(KPI_PERIODS),
  productId: uuid().nullable(),
  productName: z.string().nullable(),
  productRange: z.string().nullable(),
  validFrom: dateText(),
  validTo: dateText().nullable(),
  /** True when the KPI applies today or will apply later. */
  isActive: z.boolean(),
  targets: z.array(targetDto),
});
export type KpiDto = z.infer<typeof kpiDto>;

export const kpiListQuery = z.object({
  /** Include KPIs that were switched off. */
  includeInactive: z.enum(['true', 'false']).default('false'),
});

export const kpiHistoryDto = z.object({
  versions: z.array(
    z.object({
      id: uuid(),
      name: z.string(),
      metric: z.enum(KPI_METRICS),
      period: z.enum(KPI_PERIODS),
      productName: z.string().nullable(),
      productRange: z.string().nullable(),
      validFrom: dateText(),
      validTo: dateText().nullable(),
    }),
  ),
  targets: z.array(targetDto),
});

// ---- targets
/** The database keeps 12 digits; counts are held to a smaller limit by the service. */
const MAX_TARGET = 9_999_999_999;
const targetShape = {
  value: z.number().positive().max(MAX_TARGET),
  weight: z.number().int().min(1).max(1000).default(1),
  /** Percent cap used by the combined score. */
  capPct: z.number().int().min(1).max(1000).default(100),
  proportional: z.boolean().default(false),
  rangeStart: dateText().nullish(),
  rangeEnd: dateText().nullish(),
  validFrom: dateText().optional(),
};

/** Creates the same target for several DA and/or outlets at once (bulk action). */
export const targetBulkBody = z.object({
  seriesId: uuid(),
  scope: z.enum(TARGET_SCOPES),
  baIds: z.array(uuid()).max(100).default([]),
  outletIds: z.array(uuid()).max(100).default([]),
  ...targetShape,
});

export const targetPatchBody = z.object({
  value: z.number().positive().max(MAX_TARGET).optional(),
  weight: z.number().int().min(1).max(1000).optional(),
  capPct: z.number().int().min(1).max(1000).optional(),
  proportional: z.boolean().optional(),
  rangeEnd: dateText().optional(),
  effectiveFrom: dateText().optional(),
  retroactive: z.boolean().optional(),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const targetBulkResultDto = z.object({
  created: z.array(targetDto),
  /** Destinations that already had a target for this KPI, left untouched. */
  skipped: z.array(z.object({ baId: uuid().nullable(), outletId: uuid().nullable() })),
});

// ---- non working days
export const nonWorkingDto = z.object({
  id: uuid(),
  baId: uuid(),
  baName: z.string(),
  businessDate: dateText(),
  reason: z.string(),
  createdByName: z.string(),
  createdAt: iso(),
});
export type NonWorkingDto = z.infer<typeof nonWorkingDto>;
export const nonWorkingListQuery = z.object({
  from: dateText(),
  to: dateText(),
  baId: uuid().optional(),
});
export const nonWorkingBody = z
  .object({
    /** The DA who are off. Left out (or empty) when `allDa` is true. */
    baIds: z.array(uuid()).max(100).default([]),
    /** One day off for every active DA at once (a national holiday). */
    allDa: z.boolean().optional(),
    from: dateText(),
    to: dateText(),
    reason: z.string().trim().min(2).max(200),
  })
  .refine((body) => body.allDa === true || body.baIds.length > 0, {
    path: ['baIds'],
    message: 'nobody_chosen',
  });
export const nonWorkingResultDto = z.object({
  created: z.number().int(),
  existing: z.number().int(),
  /** Days on which the DA already has a work day: allowed, the work counts. */
  overridden: z.number().int(),
  /** The first day is before today: the reason was held to a stricter minimum and the audit says so. */
  retroactive: z.boolean(),
});

// ---- attainment
export const evalItemDto = z.object({
  seriesId: uuid(),
  kpiName: z.string(),
  metric: z.enum(KPI_METRICS),
  period: z.enum(KPI_PERIODS),
  scope: z.enum(TARGET_SCOPES),
  outletId: uuid().nullable(),
  outletName: z.string().nullable(),
  windowStart: dateText(),
  windowEnd: dateText(),
  actual: z.number(),
  baseTarget: z.number(),
  target: z.number().nullable(),
  /** Percent of the target reached, uncapped. Null when no working day is left. */
  pct: z.number().nullable(),
  weight: z.number().int(),
  capPct: z.number().int(),
  nonWorkingDays: z.number().int(),
  status: statusColor.nullable(),
});
export type EvalItemDto = z.infer<typeof evalItemDto>;

export const evalGroupDto = z.object({
  period: z.enum(KPI_PERIODS),
  items: z.array(evalItemDto),
  score: z.number().nullable(),
  scoreStatus: statusColor.nullable(),
});
export type EvalGroupDto = z.infer<typeof evalGroupDto>;

/** The DA's own performance cards: today, this week, this month, and any special range. */
export const performanceDto = z.object({
  businessDate: dateText(),
  daily: evalGroupDto,
  weekly: evalGroupDto,
  monthly: evalGroupDto,
  ranges: evalGroupDto,
  thresholds: z.object({ redBelow: z.number(), greenFrom: z.number() }),
});
export type PerformanceDto = z.infer<typeof performanceDto>;

export const attainmentQuery = z.object({
  period: z.enum(KPI_PERIODS),
  /** A date inside the day, week or month. For RANGE the start of the window to look at. */
  date: dateText(),
  rangeEnd: dateText().optional(),
  regionId: uuid().optional(),
  baId: uuid().optional(),
});
export const attainmentRowDto = z.object({
  baId: uuid(),
  baName: z.string(),
  regionName: z.string().nullable(),
  group: evalGroupDto,
});
export const attainmentDto = z.object({
  period: z.enum(KPI_PERIODS),
  date: dateText(),
  thresholds: z.object({ redBelow: z.number(), greenFrom: z.number() }),
  rows: z.array(attainmentRowDto),
});
export type AttainmentDto = z.infer<typeof attainmentDto>;
