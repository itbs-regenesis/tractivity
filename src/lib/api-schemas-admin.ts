/**
 * API contracts for the supervisor's management screens (Phase 6): promotions, simulator, audit
 * log, settings and exports.
 */
import { z } from 'zod';
import { PROMOTION_STATUSES, PROMOTION_TYPES, STACKING_MODES } from '@/domain/enums';

const id = () => z.uuid();
const iso = () => z.iso.datetime();
const count = () => z.number().int();

// ---- promotions
export const promotionAdminDto = z.object({
  id: id(),
  name: z.string(),
  description: z.string().nullable(),
  type: z.enum(PROMOTION_TYPES),
  status: z.enum(PROMOTION_STATUSES),
  params: z.record(z.string(), z.unknown()),
  startsAt: iso(),
  endsAt: iso(),
  daysOfWeek: z.array(z.number().int()).nullable(),
  allOutlets: z.boolean(),
  outletIds: z.array(id()),
  eligibleProductIds: z.array(id()),
  priority: count(),
  stackingMode: z.enum(STACKING_MODES),
  maxTotalUses: count().nullable(),
  usesCount: count(),
  createdByName: z.string(),
  createdAt: iso(),
});

export const promotionBody = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).nullish(),
  type: z.enum(PROMOTION_TYPES),
  status: z.enum(PROMOTION_STATUSES),
  params: z.record(z.string(), z.unknown()),
  startsAt: iso(),
  endsAt: iso(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7).nullable(),
  allOutlets: z.boolean(),
  outletIds: z.array(id()).max(200).default([]),
  eligibleProductIds: z.array(id()).max(200).default([]),
  priority: z.number().int().min(0).max(10_000),
  stackingMode: z.enum(STACKING_MODES),
  maxTotalUses: z.number().int().positive().max(10_000_000).nullable(),
});

export const savePromotionResultDto = z.object({
  promotion: promotionAdminDto,
  /** Ambiguous overlaps with other promotions; saving is not blocked (4.5). */
  warnings: z.array(
    z.object({
      promotionId: id(),
      name: z.string(),
      reason: z.enum(['same_priority_exclusive', 'same_skus_exclusive']),
    }),
  ),
});

export const statusBody = z.object({ status: z.enum(PROMOTION_STATUSES) });

export const simulateBody = z.object({
  outletId: id(),
  at: iso(),
  lines: z
    .array(z.object({ productId: id(), qty: z.number().int().positive().max(9_999) }))
    .min(1)
    .max(50),
  /** A promotion that is not saved yet, to see its effect before saving it. */
  draft: promotionBody.optional(),
});

export const simulateResultDto = z.object({
  running: z.array(z.object({ id: z.string(), name: z.string(), type: z.string() })),
  lines: z.array(
    z.object({
      productId: id(),
      name: z.string(),
      qty: count(),
      unitPrice: count(),
      subtotal: count(),
      lineDiscount: count(),
      basketDiscountAlloc: count(),
      total: count(),
      applied: z.array(z.object({ name: z.string(), amount: count() })),
    }),
  ),
  basket: z.array(z.object({ name: z.string(), amount: count() })),
  gifts: z.array(z.object({ name: z.string(), qty: count(), promotionName: z.string() })),
  skipped: z.array(z.object({ name: z.string(), reason: z.string() })),
  explanations: z.array(z.string()),
  grossSubtotal: count(),
  discountTotal: count(),
  grandTotal: count(),
});

// ---- audit log
export const auditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(500).optional(),
  action: z.string().trim().max(60).optional(),
  entityType: z.string().trim().max(60).optional(),
  actorId: id().optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export const auditRowDto = z.object({
  id: id(),
  at: iso(),
  actorName: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown(),
  after: z.unknown(),
  ip: z.string().nullable(),
  requestId: z.string().nullable(),
});

// ---- settings
export const settingsDto = z.object({
  voidWindowMinutes: count(),
  lowStockThreshold: count(),
  coverDaysThreshold: count(),
  defaultOpeningQty: count(),
  idleHoursThreshold: count(),
  businessName: z.string(),
  isDemoData: z.boolean(),
});
export const settingsBody = z
  .object({
    voidWindowMinutes: z.number().int().min(1).max(1_440),
    lowStockThreshold: z.number().int().min(0).max(100),
    coverDaysThreshold: z.number().int().min(1).max(60),
    defaultOpeningQty: z.number().int().min(0).max(1_000),
    idleHoursThreshold: z.number().int().min(1).max(72),
    businessName: z.string().trim().min(1).max(60),
    isDemoData: z.boolean(),
  })
  .partial();

// ---- exports
export const EXPORT_KINDS = ['sales', 'ledger', 'targets', 'promotions'] as const;
export const exportParams = z.object({ kind: z.enum(EXPORT_KINDS) });
export const exportQuery = z.object({
  format: z.enum(['csv', 'xlsx']).default('csv'),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** targets: the month (YYYY-MM); the others use from and to. */
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  outletId: id().optional(),
});

export type PromotionAdminDto = z.infer<typeof promotionAdminDto>;
export type SimulateResultDto = z.infer<typeof simulateResultDto>;
export type SettingsDto = z.infer<typeof settingsDto>;
export type AuditRowDto = z.infer<typeof auditRowDto>;
