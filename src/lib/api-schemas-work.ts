/** API contracts for the DA's work day: shifts, stock counts, sales and the history. */
import { z } from 'zod';
import { SHIFT_STATUSES, STOCK_COUNT_KINDS, WORK_SHIFT_KEYS } from '@/domain/enums';
import { catalogueItemDto, dateText, iso, page, pageQuery, uuid } from './api-schemas';

export const countLine = z.object({
  productId: uuid(),
  qty: z.number().int().min(0).max(100000),
});
export type CountLine = z.infer<typeof countLine>;

export const saleLine = z.object({
  productId: uuid(),
  qty: z.number().int().min(1).max(1000),
});
export type SaleLine = z.infer<typeof saleLine>;

// ---- shifts
export const shiftDto = z.object({
  id: uuid(),
  baId: uuid(),
  baName: z.string(),
  outletId: uuid(),
  outletName: z.string(),
  businessDate: dateText(),
  status: z.enum(SHIFT_STATUSES),
  openedAt: iso(),
  closedAt: iso().nullable(),
  /** The shift the DA chose when starting the day (Pagi, Middle or Siang); null before shifts existed. */
  workShift: z.enum(WORK_SHIFT_KEYS).nullable(),
});
export type ShiftDto = z.infer<typeof shiftDto>;

export const shiftDetailDto = shiftDto.extend({
  opening: z.array(countLine),
  closing: z.array(countLine),
  units: z.number().int(),
  transactions: z.number().int(),
});
export type ShiftDetailDto = z.infer<typeof shiftDetailDto>;

export const shiftListItemDto = shiftDto.extend({
  regionName: z.string(),
  units: z.number().int(),
  transactions: z.number().int(),
});
export type ShiftListItemDto = z.infer<typeof shiftListItemDto>;
export const shiftListQuery = z.object({
  from: dateText(),
  to: dateText(),
  regionId: uuid().optional(),
  outletId: uuid().optional(),
  baId: uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const openShiftBody = z.object({
  clientUuid: uuid(),
  outletId: uuid(),
  /** The shift the DA works today. The screen insists on it; it is optional here for queued requests of older versions. */
  workShift: z.enum(WORK_SHIFT_KEYS).optional(),
  /** Device time of the action, for the offline queue. */
  clientTime: iso().optional(),
  counts: z.array(countLine).min(1).max(500),
});
export const closeShiftBody = z.object({
  shiftId: uuid(),
  clientTime: iso().optional(),
  counts: z.array(countLine).min(1).max(500),
});
export const updateCountsBody = z.object({
  kind: z.enum(STOCK_COUNT_KINDS),
  counts: z.array(countLine).min(1).max(500),
  /** Mandatory for a Manager, optional for the DA. */
  reason: z.string().trim().min(3).max(300).optional(),
});
export const reasonBody = z.object({ reason: z.string().trim().min(3).max(300) });

export const openingSuggestionQuery = z.object({ outletId: uuid() });
export const openingSuggestionDto = z.object({
  counts: z.array(countLine),
  /** Where the numbers come from: the last closing count at the outlet, or nothing yet. */
  source: z.enum(['LAST_CLOSING', 'NONE']),
  fromDate: dateText().nullable(),
});

// ---- today
export const todayOutletDto = z.object({
  id: uuid(),
  name: z.string(),
  city: z.string(),
  /** The region of the store (a DA may work in several regions, D167). */
  regionName: z.string(),
  /** Another DA already works here today. */
  takenByOther: z.boolean(),
});
export const todayDto = z.object({
  businessDate: dateText(),
  region: z.object({ id: uuid(), name: z.string() }).nullable(),
  outlets: z.array(todayOutletDto),
  lastOutletId: uuid().nullable(),
  /** Today's work day, or an older one that was never closed. */
  shift: shiftDto.nullable(),
  /** An earlier work day that was never closed, if any (so the DA can close it). */
  staleShift: shiftDto.nullable(),
  /** Products whose opening count today was 0 (an empty counter is allowed and sells). */
  openingZero: z.array(uuid()),
  /** Set when today is marked as a day off for this DA: nothing needs to be filled in (R7). */
  dayOff: z.object({ reason: z.string() }).nullable().optional(),
  /** Sales recorded in that work day. */
  units: z.number().int(),
  transactions: z.number().int(),
  catalogue: z.array(catalogueItemDto),
  /** Largest allowed quantities, so the screens limit input the same way the server does. */
  limits: z.object({
    maxStockQty: z.number().int(),
    maxSaleItemQty: z.number().int(),
    cancelWindowMinutes: z.number().int(),
  }),
});
export type TodayDto = z.infer<typeof todayDto>;

// ---- sales
export const saleItemDto = z.object({
  productId: uuid(),
  productName: z.string(),
  range: z.string(),
  qty: z.number().int(),
});
/** What the DA sends about the customer: the name and phone number, or that they declined. */
export const customerInput = z.union([
  z.object({ declined: z.literal(true) }).strict(),
  z.object({ name: z.string().max(200), phone: z.string().max(40) }).strict(),
]);
export type CustomerBody = z.infer<typeof customerInput>;

export const CUSTOMER_STATUSES = ['RECORDED', 'DECLINED', 'NONE'] as const;
/**
 * What a sale says about its customer. NONE is a sale from before this existed or one entered by
 * a Manager without it. The name and number are only filled for people allowed to read them: the
 * Manager reads both, the DA reads their own customers' names and a masked number, the SPV only
 * the status.
 */
export const customerDto = z.object({
  status: z.enum(CUSTOMER_STATUSES),
  name: z.string().nullable(),
  phone: z.string().nullable(),
});
export type CustomerDto = z.infer<typeof customerDto>;

export const saleDto = z.object({
  id: uuid(),
  baId: uuid(),
  baName: z.string(),
  outletId: uuid(),
  outletName: z.string(),
  shiftId: uuid(),
  businessDate: dateText(),
  serverTime: iso(),
  clientTime: iso().nullable(),
  items: z.array(saleItemDto),
  units: z.number().int(),
  voidedAt: iso().nullable(),
  voidReason: z.string().nullable(),
  voidedByName: z.string().nullable(),
  correctedFrom: uuid().nullable(),
  createdByName: z.string(),
  customer: customerDto,
});
export type SaleDto = z.infer<typeof saleDto>;

export const createSaleBody = z.object({
  clientUuid: uuid(),
  clientTime: iso().optional(),
  /** Asked before the products. Omitted only by older queued requests: the sale then has no customer data. */
  customer: customerInput.optional(),
  items: z.array(saleLine).min(1).max(100),
});
export const managerSaleBody = z.object({
  shiftId: uuid(),
  items: z.array(saleLine).min(1).max(100),
  customer: customerInput.optional(),
  reason: z.string().trim().min(3).max(300),
});
export const voidSaleBody = z.object({ reason: z.string().trim().min(3).max(300).optional() });
export const correctSaleBody = z.object({
  items: z.array(saleLine).min(1).max(100),
  reason: z.string().trim().min(3).max(300),
});

export const saleListQuery = pageQuery.extend({
  from: dateText().optional(),
  to: dateText().optional(),
  baId: uuid().optional(),
  outletId: uuid().optional(),
  regionId: uuid().optional(),
  voided: z.enum(['include', 'only', 'exclude']).default('include'),
});

// ---- history (DA, read only)
export const historyDayDto = z.object({
  businessDate: dateText(),
  shiftId: uuid(),
  outletName: z.string(),
  workShift: z.enum(WORK_SHIFT_KEYS).nullable(),
  status: z.enum(SHIFT_STATUSES),
  units: z.number().int(),
  transactions: z.number().int(),
});
export type HistoryDayDto = z.infer<typeof historyDayDto>;
export const historyQuery = z.object({
  limit: z.coerce.number().int().min(1).max(60).default(30),
  before: dateText().optional(),
});
export const historyDto = z.object({
  items: z.array(historyDayDto),
  nextBefore: dateText().nullable(),
});

export const shiftPage = page(shiftDto);
