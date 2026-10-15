/**
 * Ledger rules: pure checks shared by the ledger service and the tests. Stock only changes by
 * appending movements; the signed delta must make sense for its type, and the balance can never
 * go below zero.
 */
import { AppError } from './errors';

export const MOVEMENT_TYPES = [
  'opening',
  'sale',
  'void_sale',
  'return_in',
  'restock_in',
  'adjustment',
  'gift_out',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const MOVEMENT_REF_TYPES = [
  'sales_order',
  'stock_request',
  'opening',
  'direct_entry',
] as const;
export type MovementRefType = (typeof MOVEMENT_REF_TYPES)[number];

/** Which direction each type moves stock. `adjustment` is the only type that goes both ways. */
export const MOVEMENT_DIRECTION: Record<MovementType, 'in' | 'out' | 'either'> = {
  opening: 'in',
  sale: 'out',
  gift_out: 'out',
  void_sale: 'in',
  return_in: 'in',
  restock_in: 'in',
  adjustment: 'either',
};

export type MovementInput = {
  outletId: string;
  productId: string;
  type: MovementType;
  qtyDelta: number;
  refType: MovementRefType;
  refId?: string | null;
  reason?: string | null;
  createdBy: string;
  /** When it happened. Only the seed and tests set it; normally the database clock is used. */
  at?: Date;
};

export function assertValidMovement(movement: MovementInput): void {
  const { type, qtyDelta } = movement;
  if (!Number.isSafeInteger(qtyDelta) || qtyDelta === 0) {
    throw new AppError('INVALID_MOVEMENT', { type, qtyDelta, rule: 'non-zero integer' });
  }
  const direction = MOVEMENT_DIRECTION[type];
  if ((direction === 'in' && qtyDelta < 0) || (direction === 'out' && qtyDelta > 0)) {
    throw new AppError('INVALID_MOVEMENT', {
      type,
      qtyDelta,
      rule: `must move stock ${direction}`,
    });
  }
  if (type === 'adjustment' && !movement.reason?.trim()) {
    throw new AppError('INVALID_MOVEMENT', { type, qtyDelta, rule: 'adjustment needs a reason' });
  }
}

/** New on hand quantity after a movement, or STOCK_INSUFFICIENT if it would go negative. */
export function applyDelta(onHand: number, qtyDelta: number): number {
  const next = onHand + qtyDelta;
  if (next < 0) {
    throw new AppError('STOCK_INSUFFICIENT', { available: onHand, requested: -qtyDelta });
  }
  return next;
}

/** Stable key for one stock position. Ids are UUIDs, which never contain the ":" separator. */
export function positionKey(outletId: string, productId: string): string {
  return `${outletId}:${productId}`;
}

/** Total order on positions. Every transaction locks balance rows in this order. */
export function comparePositions(
  a: { outletId: string; productId: string },
  b: { outletId: string; productId: string },
): number {
  if (a.outletId !== b.outletId) return a.outletId < b.outletId ? -1 : 1;
  if (a.productId !== b.productId) return a.productId < b.productId ? -1 : 1;
  return 0;
}
