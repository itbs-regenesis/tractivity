/**
 * Refund arithmetic for returns (4.6). The refund for a unit is the net price actually paid: the
 * line total divided by its quantity. Dividing leaves remainders, so refunds are computed on
 * cumulative units: the refund for units already returned is subtracted from the refund for
 * all units returned so far. Returning every unit of a line always refunds exactly its total.
 */
import { AppError } from './errors';
import { roundDivHalfUp } from './money';

/** Refund for the first `units` units of a line (half up), for 0 <= units <= lineQty. */
export function cumulativeRefund(lineTotal: number, lineQty: number, units: number): number {
  if (!Number.isSafeInteger(lineQty) || lineQty < 1 || units < 0 || units > lineQty) {
    throw new AppError('INVALID_AMOUNT', { lineQty, units });
  }
  if (units === 0 || lineTotal === 0) return 0;
  if (units === lineQty) return lineTotal;
  return roundDivHalfUp(BigInt(lineTotal) * BigInt(units), lineQty);
}

/** Refund for returning `units` more units when `alreadyReturned` units were refunded before. */
export function refundFor(
  lineTotal: number,
  lineQty: number,
  alreadyReturned: number,
  units: number,
): number {
  return (
    cumulativeRefund(lineTotal, lineQty, alreadyReturned + units) -
    cumulativeRefund(lineTotal, lineQty, alreadyReturned)
  );
}
