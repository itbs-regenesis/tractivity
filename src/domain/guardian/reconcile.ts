import type { ReconciliationStatus } from '../enums';

export type ClaimRow = { outletId: string; productId: string; baId: string; claimed: number };
/** Quantity Guardian reports for an outlet and product. A row with qty 0 still counts as present. */
export type GuardianRow = { outletId: string; productId: string; qty: number };

export type ReconRow = {
  outletId: string;
  productId: string;
  /** Null for a line that only Guardian reported (nobody claimed it). */
  baId: string | null;
  claimed: number;
  /** Guardian's quantity for the whole outlet and product. */
  guardianQty: number;
  verified: number;
  diff: number;
  status: ReconciliationStatus;
};

/** Splits `total` over weights in whole units by the largest remainder method; never above a weight. */
export function allocateProportionally(total: number, weights: ReadonlyArray<number>): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  if (total >= sum) return [...weights];
  const ideal = weights.map((w) => (w * total) / sum);
  const floors = ideal.map((x) => Math.floor(x + 1e-9));
  let left = Math.min(total, sum) - floors.reduce((a, b) => a + b, 0);
  const order = ideal
    .map((x, index) => ({ index, fraction: x - Math.floor(x + 1e-9) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    if ((floors[index] as number) < (weights[index] as number)) {
      floors[index] = (floors[index] as number) + 1;
      left--;
    }
  }
  return floors;
}

const key = (outletId: string, productId: string) => `${outletId}|${productId}`;

/**
 * Claims versus Guardian per outlet x product x BA (spec section 8). Verified is the smaller of the
 * claim and Guardian's quantity; when several BAs claimed the same outlet and product in the month,
 * Guardian's quantity is shared in proportion to their claims. A claim on an outlet and product
 * with no row in the report is TIDAK_ADA_DI_LAPORAN, a claim above Guardian's quantity is MELEBIHI.
 * This limits claims, it does not prove them: Guardian also sells to people no BA served.
 */
export function reconcile(
  claims: ReadonlyArray<ClaimRow>,
  guardian: ReadonlyArray<GuardianRow>,
): ReconRow[] {
  const guardianTotals = new Map<string, number>();
  for (const row of guardian) {
    const k = key(row.outletId, row.productId);
    guardianTotals.set(k, (guardianTotals.get(k) ?? 0) + row.qty);
  }

  const claimsByKey = new Map<string, ClaimRow[]>();
  for (const claim of claims) {
    if (claim.claimed <= 0) continue;
    const k = key(claim.outletId, claim.productId);
    const list = claimsByKey.get(k) ?? [];
    list.push(claim);
    claimsByKey.set(k, list);
  }

  const out: ReconRow[] = [];
  for (const [k, list] of claimsByKey) {
    const sorted = [...list].sort((a, b) => a.baId.localeCompare(b.baId));
    const guardianQty = guardianTotals.get(k);
    const present = guardianQty !== undefined;
    const verified = present
      ? allocateProportionally(
          guardianQty,
          sorted.map((c) => c.claimed),
        )
      : sorted.map(() => 0);
    sorted.forEach((claim, i) => {
      const v = Math.min(claim.claimed, verified[i] as number);
      out.push({
        outletId: claim.outletId,
        productId: claim.productId,
        baId: claim.baId,
        claimed: claim.claimed,
        guardianQty: guardianQty ?? 0,
        verified: v,
        diff: claim.claimed - v,
        status: !present ? 'TIDAK_ADA_DI_LAPORAN' : claim.claimed <= v ? 'SESUAI' : 'MELEBIHI',
      });
    });
  }

  for (const [k, qty] of guardianTotals) {
    if (claimsByKey.has(k)) continue;
    const [outletId, productId] = k.split('|') as [string, string];
    out.push({
      outletId,
      productId,
      baId: null,
      claimed: 0,
      guardianQty: qty,
      verified: 0,
      diff: 0,
      status: 'SESUAI',
    });
  }
  return out.sort(
    (a, b) =>
      a.outletId.localeCompare(b.outletId) ||
      a.productId.localeCompare(b.productId) ||
      (a.baId ?? '').localeCompare(b.baId ?? ''),
  );
}

export type VerifiedSummary = { claimed: number; verified: number; ratio: number | null };

/** Verified share of the claims, as a fraction (1 = every claim is covered). Null with no claims. */
export function verifiedSummary(
  rows: ReadonlyArray<Pick<ReconRow, 'claimed' | 'verified'>>,
): VerifiedSummary {
  const claimed = rows.reduce((sum, r) => sum + r.claimed, 0);
  const verified = rows.reduce((sum, r) => sum + r.verified, 0);
  return { claimed, verified, ratio: claimed === 0 ? null : verified / claimed };
}
