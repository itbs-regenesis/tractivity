/**
 * API contracts for field data: Data Traffic (the DA) and stock visits (the SPV). Every record
 * carries its two clocks (capturedAt, recordedAt) and who recorded it, see D103.
 */

import { z } from 'zod';
import { isCompetitorTag } from '@/domain/competitor';
import { dateText, iso, page, pageQuery, uuid } from './api-schemas';

const count = () => z.number().int().min(0).max(100000);

// ---- Data Traffic
export const trafficBody = z.object({
  clientUuid: uuid(),
  /** Device time when the numbers were seen, for the offline queue. */
  clientTime: iso().optional(),
  /** People who came into the shop. */
  visitors: count(),
  /** People the DA approached. */
  approached: count(),
  /** People who only looked around at the Uriage counter. */
  browsing: count(),
  /** Uriage purchases the shop counted itself, when the DA can read it from the cashier. */
  storeUriageTransactions: count().nullable().optional(),
  note: z.string().trim().max(300).optional(),
  /** Tapped tags "BRAND:TYPE" of what competitors do (D138). */
  competitorTags: z.array(z.string().refine(isCompetitorTag, 'unknown_tag')).max(30).optional(),
  /** How long a product has been out of stock at the shop, if any (free text, D129). */
  stockOutNote: z.string().trim().max(500).optional(),
  /** What competitors do at the shop: promo, gift with purchase and so on (free text, D129). */
  competitorActivity: z.string().trim().max(500).optional(),
});
export type TrafficBody = z.infer<typeof trafficBody>;

/** The trail of one record: when, by whom, and whether it came late from an offline tablet. */
export const recordTrailDto = z.object({
  capturedAt: iso(),
  recordedAt: iso(),
  recordedByName: z.string(),
  late: z.boolean(),
});

export const trafficFigures = z.object({
  visitors: z.number().int(),
  approached: z.number().int(),
  /** People who entered the derma skincare aisle; null = not asked that day (history), never 0. */
  browsing: z.number().int().nullable(),
  storeUriageTransactions: z.number().int().nullable(),
});

export const trafficDayDto = z.object({
  shiftId: uuid(),
  businessDate: dateText(),
  baId: uuid(),
  baName: z.string(),
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  /** The newest revision; null when the DA has not entered the numbers for that day. */
  current: trafficFigures
    .extend({
      revision: z.number().int(),
      note: z.string().nullable(),
      stockOutNote: z.string().nullable(),
      competitorActivity: z.string().nullable(),
      competitorTags: z.array(z.string()),
    })
    .nullable(),
  trail: recordTrailDto.nullable(),
  revisions: z.number().int(),
  /** Uriage purchases in the DA's own sales log that day (not voided), computed, never typed. */
  uriageTransactions: z.number().int(),
  uriageUnits: z.number().int(),
});
export type TrafficDayDto = z.infer<typeof trafficDayDto>;

/** Percentages of visitors; null while there are no visitors to divide by. */
export const trafficFunnelDto = z.object({
  visitors: z.number().int(),
  approached: z.number().int(),
  /** Null when no reported day has it (the question did not exist yet). */
  browsing: z.number().int().nullable(),
  bought: z.number().int(),
  approachRate: z.number().nullable(),
  browsingRate: z.number().nullable(),
  buyingRate: z.number().nullable(),
  /** Days with numbers, and days worked without any. */
  daysReported: z.number().int(),
  daysMissing: z.number().int(),
  /** Reported days that have no aisle count (history); left out of its percentage. */
  daysBrowsingNotAvailable: z.number().int(),
});
export type TrafficFunnelDto = z.infer<typeof trafficFunnelDto>;

export const trafficListQuery = z.object({
  from: dateText(),
  to: dateText(),
  regionId: uuid().optional(),
  outletId: uuid().optional(),
  baId: uuid().optional(),
});
export const trafficListDto = z.object({
  funnel: trafficFunnelDto,
  days: z.array(trafficDayDto),
  /** The list is cut at this many days; the funnel is always over all of them. */
  truncated: z.boolean(),
});
export type TrafficListDto = z.infer<typeof trafficListDto>;

export const trafficRevisionDto = trafficFigures.extend({
  revision: z.number().int(),
  note: z.string().nullable(),
  stockOutNote: z.string().nullable(),
  competitorActivity: z.string().nullable(),
  competitorTags: z.array(z.string()),
  trail: recordTrailDto,
});
export const trafficRevisionsDto = z.object({ items: z.array(trafficRevisionDto) });

/** The DA's own screen: today's numbers, the sales count beside them, and the history of the day. */
export const trafficTodayDto = z.object({
  shift: z.object({ id: uuid(), outletName: z.string(), status: z.string() }).nullable(),
  current: trafficDayDto.shape.current,
  trail: recordTrailDto.nullable(),
  uriageTransactions: z.number().int(),
  uriageUnits: z.number().int(),
});
export type TrafficTodayDto = z.infer<typeof trafficTodayDto>;

// ---- stock visits
export const stockVisitLine = z.object({
  productId: uuid(),
  qty: z.number().int().min(0).max(100000),
});
export const stockVisitBody = z.object({
  clientUuid: uuid(),
  clientTime: iso().optional(),
  outletId: uuid(),
  /** The supervisor advises going back to Guardian for a restock. */
  restockAdvised: z.boolean().default(false),
  note: z.string().trim().max(300).optional(),
  /** Only the products that were counted. */
  items: z.array(stockVisitLine).min(1).max(500),
});
export type StockVisitBody = z.infer<typeof stockVisitBody>;

export const stockVisitDto = z.object({
  id: uuid(),
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  businessDate: dateText(),
  visitedById: uuid(),
  visitedByName: z.string(),
  restockAdvised: z.boolean(),
  note: z.string().nullable(),
  itemCount: z.number().int(),
  lowCount: z.number().int(),
  lowLevel: z.number().int(),
  capturedAt: iso(),
  recordedAt: iso(),
  late: z.boolean(),
});
export type StockVisitDto = z.infer<typeof stockVisitDto>;

export const stockVisitItemDto = z.object({
  productId: uuid(),
  productName: z.string(),
  range: z.string(),
  qty: z.number().int(),
  low: z.boolean(),
});
export const stockVisitDetailDto = stockVisitDto.extend({ items: z.array(stockVisitItemDto) });
export type StockVisitDetailDto = z.infer<typeof stockVisitDetailDto>;

export const stockVisitListQuery = pageQuery.extend({
  from: dateText().optional(),
  to: dateText().optional(),
  regionId: uuid().optional(),
  outletId: uuid().optional(),
});
export const stockVisitPage = page(stockVisitDto);

export const STOCK_WATCH_STATUSES = ['RESTOCK', 'LOW', 'OK', 'STALE', 'NONE'] as const;
export const stockWatchRowDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  status: z.enum(STOCK_WATCH_STATUSES),
  visit: stockVisitDto.nullable(),
  /** The products at or below the low level in the newest visit, lowest first. */
  lowItems: z.array(z.object({ productName: z.string(), qty: z.number().int() })),
  daysSince: z.number().int().nullable(),
});
export type StockWatchRowDto = z.infer<typeof stockWatchRowDto>;
export const stockWatchDto = z.object({
  rows: z.array(stockWatchRowDto),
  lowLevel: z.number().int(),
  staleDays: z.number().int(),
});
export type StockWatchDto = z.infer<typeof stockWatchDto>;

export const lastCountsQuery = z.object({ outletId: uuid() });
export const lastCountsDto = z.object({
  visit: stockVisitDto.nullable(),
  counts: z.array(stockVisitLine),
});
export type LastCountsDto = z.infer<typeof lastCountsDto>;
