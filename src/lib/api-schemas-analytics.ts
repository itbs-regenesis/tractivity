/** API contract for the per DA analysis (D174). */
import { z } from 'zod';
import { PROMO_TYPES } from '@/domain/events';
import { dateText, iso, uuid } from './api-schemas';

export const daAnalyticsQuery = z.object({ from: dateText(), to: dateText() });

const count = z.number().int();

export const daAnalyticsDto = z.object({
  baId: uuid(),
  baName: z.string(),
  from: dateText(),
  to: dateText(),
  totals: z.object({
    valueIdr: z.number(),
    units: count,
    transactions: count,
    activeDays: count,
    valuePerTransaction: z.number().nullable(),
  }),
  daily: z.array(
    z.object({ date: dateText(), valueIdr: z.number(), units: count, transactions: count }),
  ),
  products: z.array(
    z.object({ productId: uuid(), name: z.string(), units: count, valueIdr: z.number() }),
  ),
  stores: z.array(
    z.object({
      outletId: uuid(),
      name: z.string(),
      activeDays: count,
      units: count,
      transactions: count,
      valueIdr: z.number(),
    }),
  ),
  log: z.array(
    z.object({
      saleId: uuid(),
      businessDate: dateText(),
      serverTime: iso(),
      outletName: z.string(),
      items: z.array(z.object({ name: z.string(), qty: count, valueIdr: z.number() })),
      units: count,
      valueIdr: z.number(),
      voided: z.boolean(),
    }),
  ),
  unpricedUnits: count,
  events: z.array(
    z.object({
      id: uuid(),
      name: z.string(),
      startDate: dateText(),
      endDate: dateText(),
      promoTypes: z.array(z.enum(PROMO_TYPES)),
      outlets: z.array(z.string()),
    }),
  ),
});
export type DaAnalyticsDto = z.infer<typeof daAnalyticsDto>;
