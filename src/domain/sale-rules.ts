/**
 * Pure rules around recording and voiding a sale (spec 4.4, 4.6), shared by the services and the
 * tests so the boundaries are written down once.
 */
import { type BusinessDate, businessDateOf } from './dates';

export const OCCURRED_AT_MAX_AGE_MS = 48 * 60 * 60 * 1000;

/** A BA may only report a sale made in [now - 48h, now]. */
export function occurredAtAllowedForSales(occurredAt: Date, now: Date): boolean {
  const age = now.getTime() - occurredAt.getTime();
  return age >= 0 && age <= OCCURRED_AT_MAX_AGE_MS;
}

/**
 * A BA may void their own sale within the window and on the same business day (4.6). The window
 * is measured from the server time the sale was created, never from the device clock.
 */
export function baCanVoid(
  order: { createdAt: Date; businessDate: BusinessDate | string },
  now: Date,
  windowMinutes: number,
): boolean {
  const age = now.getTime() - order.createdAt.getTime();
  if (age < 0 || age > windowMinutes * 60_000) return false;
  return businessDateOf(order.createdAt) === businessDateOf(now);
}
