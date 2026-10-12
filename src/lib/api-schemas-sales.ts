/**
 * API contracts for stock and sales (Phase 3). Same rules as api-schemas.ts: these schemas are
 * the single source of truth for validation, OpenAPI and the browser types.
 */
import { z } from 'zod';
import { PROMOTION_STATUSES, PROMOTION_TYPES, STACKING_MODES } from '@/domain/enums';

const iso = () => z.iso.datetime();
const id = () => z.uuid();
const rupiah = () => z.number().int().nonnegative();
const qty = () => z.number().int().positive().max(9_999);
const businessDate = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---- stock
export const stockQuery = z.object({
  /** Supervisors name the outlet; a BA always means their active outlet. */
  outletId: id().optional(),
  q: z.string().trim().max(100).optional(),
  filter: z.enum(['all', 'low', 'out']).default('all'),
});

export const stockItemDto = z.object({
  productId: id(),
  skuCode: z.string(),
  name: z.string(),
  category: z.string(),
  barcode: z.string().nullable(),
  onHand: z.number().int(),
  /** False for a SKU added after the outlet was initialized and not yet counted. */
  skuInitialized: z.boolean(),
});

export const stockListDto = z.object({
  outletId: id(),
  outletName: z.string(),
  initialized: z.boolean(),
  defaultOpeningQty: z.number().int(),
  lowStockThreshold: z.number().int(),
  items: z.array(stockItemDto),
});

export const openingBody = z.object({
  outletId: id(),
  counts: z
    .array(z.object({ productId: id(), countedQty: z.number().int().min(0).max(99_999) }))
    .min(1)
    .max(500),
});
export const openingSkuBody = z.object({
  outletId: id(),
  productId: id(),
  countedQty: z.number().int().min(0).max(99_999),
});
export const openingResultDto = z.object({
  outletId: id(),
  skusCounted: z.number().int(),
  unitsRecorded: z.number().int(),
});

// ---- catalog for the sell screen (preview uses the same engine as the server)
export const promotionDto = z.object({
  id: id(),
  name: z.string(),
  type: z.enum(PROMOTION_TYPES),
  status: z.enum(PROMOTION_STATUSES),
  params: z.record(z.string(), z.unknown()),
  startsAt: iso(),
  endsAt: iso(),
  daysOfWeek: z.array(z.number().int()).nullable(),
  outletIds: z.array(id()).nullable(),
  eligibleProductIds: z.array(id()).nullable(),
  priority: z.number().int(),
  stacking: z.enum(STACKING_MODES),
  maxTotalUses: z.number().int().nullable(),
  usesCount: z.number().int(),
  createdAt: iso(),
});

export const catalogItemDto = z.object({
  productId: id(),
  skuCode: z.string(),
  name: z.string(),
  category: z.string(),
  variantSize: z.string().nullable(),
  barcode: z.string().nullable(),
  unitPrice: rupiah(),
  onHand: z.number().int(),
});

export const catalogDto = z.object({
  outletId: id(),
  outletName: z.string(),
  initialized: z.boolean(),
  items: z.array(catalogItemDto),
  promotions: z.array(promotionDto),
  /** Names of gift products, which may not be sold products. */
  giftProducts: z.record(z.string(), z.object({ skuCode: z.string(), name: z.string() })),
  lowStockThreshold: z.number().int(),
});

// ---- sales
export const createSaleBody = z.object({
  clientUuid: id(),
  outletId: id(),
  lines: z
    .array(z.object({ productId: id(), qty: qty() }))
    .min(1)
    .max(100),
  /** What the screen showed. The server compares it with its own total (PRICE_CHANGED). */
  clientGrandTotal: rupiah(),
  /** Supervisor correction sales only: when the sale really happened, and why it is entered now. */
  occurredAt: iso().optional(),
  backdatedReason: z.string().trim().min(3).max(300).optional(),
  note: z.string().trim().max(300).optional(),
});

export const salePromotionDto = z.object({
  promotionId: id(),
  name: z.string(),
  type: z.enum(PROMOTION_TYPES),
  amount: rupiah(),
  units: z.number().int().optional(),
});

export const saleLineDto = z.object({
  id: id(),
  productId: id(),
  skuCode: z.string(),
  name: z.string(),
  qty: z.number().int(),
  unitPrice: rupiah(),
  lineSubtotal: rupiah(),
  lineDiscount: rupiah(),
  basketDiscountAlloc: rupiah(),
  lineTotal: rupiah(),
  isGift: z.boolean(),
  promotions: z.array(salePromotionDto),
});

export const saleDto = z.object({
  id: id(),
  receiptNo: z.string(),
  clientUuid: id(),
  outletId: id(),
  outletCode: z.string(),
  outletName: z.string(),
  createdBy: id(),
  createdByName: z.string(),
  occurredAt: iso(),
  createdAt: iso(),
  businessDate: businessDate(),
  status: z.enum(['completed', 'voided']),
  grossSubtotal: rupiah(),
  discountTotal: rupiah(),
  grandTotal: rupiah(),
  note: z.string().nullable(),
  isBackdated: z.boolean(),
  backdatedReason: z.string().nullable(),
  voidedAt: iso().nullable(),
  voidReason: z.string().nullable(),
  /** Whether the person asking may void it right now. */
  canVoid: z.boolean(),
  lines: z.array(saleLineDto),
  basketPromotions: z.array(salePromotionDto),
});

export const createSaleResultDto = z.object({
  sale: saleDto,
  /** True when this request had already been saved and the stored result is returned. */
  replayed: z.boolean(),
});

export const saleSummaryDto = z.object({
  id: id(),
  receiptNo: z.string(),
  outletId: id(),
  outletName: z.string(),
  createdBy: id(),
  createdByName: z.string(),
  createdAt: iso(),
  businessDate: businessDate(),
  status: z.enum(['completed', 'voided']),
  units: z.number().int(),
  grandTotal: rupiah(),
  canVoid: z.boolean(),
});

export const salesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(500).optional(),
  from: businessDate().optional(),
  to: businessDate().optional(),
  status: z.enum(['completed', 'voided']).optional(),
  /** Supervisors only; a BA always sees just their own. */
  outletId: id().optional(),
  userId: id().optional(),
  q: z.string().trim().max(60).optional(),
});

export const voidBody = z.object({ reason: z.string().trim().min(3).max(300) });

export type PromotionDto = z.infer<typeof promotionDto>;
export type CatalogDto = z.infer<typeof catalogDto>;
export type CatalogItemDto = z.infer<typeof catalogItemDto>;
export type SaleDto = z.infer<typeof saleDto>;
export type SaleSummaryDto = z.infer<typeof saleSummaryDto>;
export type SaleLineDto = z.infer<typeof saleLineDto>;
export type StockListDto = z.infer<typeof stockListDto>;
export type StockItemDto = z.infer<typeof stockItemDto>;
