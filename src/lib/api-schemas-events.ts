/** API contracts for the event and promo calendar (D173). */
import { z } from 'zod';
import { PROMO_TYPES } from '@/domain/events';
import { dateText, iso, uuid } from './api-schemas';

export const eventDiscountDto = z.object({
  productId: uuid(),
  productName: z.string(),
  percent: z.number().min(0).max(100),
});

export const eventDto = z.object({
  id: uuid(),
  name: z.string(),
  startDate: dateText(),
  endDate: dateText(),
  note: z.string().nullable(),
  promoTypes: z.array(z.enum(PROMO_TYPES)),
  otherPromo: z.string().nullable(),
  /** The stores of the event the reader may see (all of them for staff). */
  outlets: z.array(z.object({ id: uuid(), name: z.string() })),
  discounts: z.array(eventDiscountDto),
  createdByName: z.string(),
  createdAt: iso(),
  /** Whether the reader may change or remove it. */
  canEdit: z.boolean(),
});
export type EventDto = z.infer<typeof eventDto>;

export const eventListQuery = z.object({ from: dateText(), to: dateText() });

export const eventListDto = z.object({ items: z.array(eventDto) });
export type EventListDto = z.infer<typeof eventListDto>;

export const eventBody = z.object({
  name: z.string().trim().min(2).max(100),
  startDate: dateText(),
  endDate: dateText(),
  outletIds: z.array(uuid()).min(1).max(300),
  note: z.string().trim().max(1000).nullish(),
  promoTypes: z.array(z.enum(PROMO_TYPES)).min(1).max(PROMO_TYPES.length),
  otherPromo: z.string().trim().max(80).nullish(),
  discounts: z
    .array(z.object({ productId: uuid(), percent: z.number().min(0).max(100) }))
    .max(2000)
    .default([]),
});
export type EventBody = z.infer<typeof eventBody>;

export const eventOptionsDto = z.object({
  outlets: z.array(
    z.object({ id: uuid(), name: z.string(), city: z.string(), regionName: z.string() }),
  ),
  products: z.array(z.object({ id: uuid(), name: z.string(), range: z.string() })),
});
export type EventOptionsDto = z.infer<typeof eventOptionsDto>;
