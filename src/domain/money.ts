/**
 * Money is integer rupiah. No floats anywhere: every product below is computed with BigInt so
 * intermediate values cannot lose precision, and results are checked to be safe integers.
 */
import { AppError } from './errors';

export type Rupiah = number & { readonly __brand: 'Rupiah' };
/** Basis points: 1/100 of a percent. 12.50 percent is 1250. numeric(5,2) maps to this exactly. */
export type Bps = number & { readonly __brand: 'Bps' };

export const BPS_PER_UNIT = 10_000n; // 100 percent

export function rupiah(value: number): Rupiah {
  if (!Number.isSafeInteger(value)) {
    throw new AppError('INVALID_AMOUNT', { value: String(value) });
  }
  return value as Rupiah;
}

export function isRupiah(value: unknown): value is Rupiah {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function addRupiah(...values: number[]): Rupiah {
  let total = 0n;
  for (const value of values) total += BigInt(rupiah(value));
  return toRupiah(total);
}

function toRupiah(value: bigint): Rupiah {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new AppError('INVALID_AMOUNT', { value: value.toString() });
  }
  return Number(value) as Rupiah;
}

/** round_half_up(numerator / denominator) for non negative numerator and positive denominator. */
export function roundDivHalfUp(numerator: bigint | number, denominator: bigint | number): Rupiah {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  if (n < 0n || d <= 0n) throw new AppError('INVALID_AMOUNT', { numerator: String(n) });
  return toRupiah((2n * n + d) / (2n * d));
}

/** Parses a numeric(5,2) style text ("12.5", "12.50", "100") into basis points, with no float. */
export function parsePercent(text: string): Bps {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new AppError('INVALID_AMOUNT', { value: text });
  const whole = BigInt(match[1] ?? '0');
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return Number(whole * 100n + fraction) as Bps;
}

/** round_half_up(amount * pct / 100) to a whole rupiah. */
export function percentOf(amount: number, bps: number): Rupiah {
  if (!Number.isSafeInteger(bps) || bps < 0) throw new AppError('INVALID_AMOUNT', { bps });
  return roundDivHalfUp(BigInt(rupiah(amount)) * BigInt(bps), BPS_PER_UNIT);
}

/** A discount can never exceed the amount it applies to, and is never negative. */
export function clampDiscount(discount: number, subtotal: number): Rupiah {
  const d = rupiah(discount);
  const s = rupiah(subtotal);
  if (d < 0) return 0 as Rupiah;
  return (d > s ? s : d) as Rupiah;
}

/**
 * Largest remainder method: splits `total` over `weights` proportionally so that the integer
 * parts sum to exactly `total`. Ties on the remainder go to the lower index, so the result is
 * deterministic. If total <= sum(weights), no part exceeds its own weight.
 */
export function allocateLargestRemainder(total: number, weights: readonly number[]): number[] {
  const t = BigInt(rupiah(total));
  if (t < 0n) throw new AppError('INVALID_AMOUNT', { total });
  if (weights.length === 0) {
    if (t === 0n) return [];
    throw new AppError('INVALID_AMOUNT', { total });
  }

  const w = weights.map((weight) => {
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new AppError('INVALID_AMOUNT', { weight });
    }
    return BigInt(weight);
  });
  const weightSum = w.reduce((sum, weight) => sum + weight, 0n);
  if (weightSum === 0n) {
    if (t === 0n) return w.map(() => 0);
    throw new AppError('INVALID_AMOUNT', { total });
  }

  const parts = w.map((weight, index) => {
    const product = t * weight;
    return { index, base: product / weightSum, remainder: product % weightSum };
  });
  let leftover = t - parts.reduce((sum, part) => sum + part.base, 0n);

  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  const extra = new Set<number>();
  for (const part of byRemainder) {
    if (leftover === 0n) break;
    extra.add(part.index);
    leftover -= 1n;
  }
  return parts.map((part) => Number(part.base) + (extra.has(part.index) ? 1 : 0));
}
