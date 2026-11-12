/**
 * A hint for the supervisor: where one product could be moved from a store that has plenty and
 * sells it slowly to a store that ran out (D126). It only reads the estimated stock; nothing is
 * recorded, reserved or ordered, and the people decide. Pure, so the rule is tested on its own.
 *
 * A store is a TARGET when its stock is at or below the low level. A store is a DONOR when it has
 * more than it needs: it keeps the larger of twice the low level and what it sold of the product in
 * the last 14 days (two weeks of its own sales), and only the rest can move. Targets are served
 * from the emptiest up, donors from the biggest surplus down.
 */

export type StockPoint = {
  outletId: string;
  outletName: string;
  qty: number;
  /** Units of this product sold at the store in the last 14 days. */
  sold14: number;
};

export type TransferHint = {
  fromOutletId: string;
  fromOutletName: string;
  toOutletId: string;
  toOutletName: string;
  qty: number;
};

/** What a store should hold: twice the low level, or two weeks of its own sales if that is more. */
export function wantedLevel(point: Pick<StockPoint, 'sold14'>, lowLevel: number): number {
  return Math.max(lowLevel * 2, point.sold14);
}

export function suggestTransfers(points: readonly StockPoint[], lowLevel: number): TransferHint[] {
  const targets = points
    .filter((p) => p.qty <= lowLevel)
    .map((p) => ({ ...p, need: wantedLevel(p, lowLevel) - p.qty }))
    .filter((p) => p.need > 0)
    .sort(
      (a, b) => a.qty - b.qty || b.sold14 - a.sold14 || a.outletName.localeCompare(b.outletName),
    );
  const donors = points
    .map((p) => ({ ...p, spare: p.qty - wantedLevel(p, lowLevel) }))
    .filter((p) => p.qty > lowLevel && p.spare > 0)
    .sort(
      (a, b) =>
        b.spare - a.spare || a.sold14 - b.sold14 || a.outletName.localeCompare(b.outletName),
    );

  const hints: TransferHint[] = [];
  for (const target of targets) {
    let need = target.need;
    for (const donor of donors) {
      if (need <= 0) break;
      if (donor.spare <= 0 || donor.outletId === target.outletId) continue;
      const qty = Math.min(donor.spare, need);
      hints.push({
        fromOutletId: donor.outletId,
        fromOutletName: donor.outletName,
        toOutletId: target.outletId,
        toOutletName: target.outletName,
        qty,
      });
      donor.spare -= qty;
      need -= qty;
    }
  }
  return hints;
}
