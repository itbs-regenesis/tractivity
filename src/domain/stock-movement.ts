/**
 * Two records the supervisor makes so the live stock stops drifting (D139): a DELIVERY (goods came
 * into a store from Guardian) and a TRANSFER (units moved from one store to another). There is no
 * price, no order and no approval; it only says where units went, and the estimate of the store
 * stock adds or takes them after the last count.
 */
export const MOVEMENT_KINDS = ['DELIVERY', 'TRANSFER'] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

/** The change of stock a movement makes at one store. */
export function movementEffect(
  movement: { kind: MovementKind; fromOutletId: string | null; toOutletId: string; qty: number },
  outletId: string,
): number {
  let effect = 0;
  if (movement.toOutletId === outletId) effect += movement.qty;
  if (movement.kind === 'TRANSFER' && movement.fromOutletId === outletId) effect -= movement.qty;
  return effect;
}
