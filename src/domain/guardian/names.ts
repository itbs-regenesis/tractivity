/**
 * Name matching for the Guardian import: outlet and product names in the report rarely match the
 * master data letter for letter. Everything here is pure text work so it can be tested on its own.
 */

/** Words that carry no identity in an outlet name ("Guardian" is on every one). */
const OUTLET_NOISE = new Set(['guardian', 'gdn', 'store', 'outlet', 'toko', 'pt']);
/** Words that carry no identity in a product name (the brand is on every one). */
const PRODUCT_NOISE = new Set(['uriage']);

export type NameKind = 'OUTLET' | 'PRODUCT';

/**
 * Lowercase, accent free, punctuation free, single spaced, with digits split from letters
 * ("50ml" becomes "50 ml", "spf50+" becomes "spf 50") and brand noise words dropped.
 */
export function normalizeName(text: string, kind: NameKind): string {
  const noise = kind === 'OUTLET' ? OUTLET_NOISE : PRODUCT_NOISE;
  const cleaned = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' dan ')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const tokens = cleaned.split(' ').filter((token) => token !== '' && !noise.has(token));
  // A name made only of noise words keeps them, so it never normalizes to nothing.
  return (tokens.length > 0 ? tokens : cleaned.split(' ').filter(Boolean)).join(' ');
}

function bigrams(text: string): Map<string, number> {
  const padded = ` ${text} `;
  const grams = new Map<string, number>();
  for (let i = 0; i < padded.length - 1; i++) {
    const gram = padded.slice(i, i + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  return grams;
}

/** Sorensen-Dice coefficient over character bigrams, 0 to 1. */
export function diceCoefficient(a: string, b: string): number {
  if (a === b) return 1;
  const ga = bigrams(a);
  const gb = bigrams(b);
  let overlap = 0;
  let total = 0;
  for (const count of ga.values()) total += count;
  for (const count of gb.values()) total += count;
  for (const [gram, count] of ga) overlap += Math.min(count, gb.get(gram) ?? 0);
  return total === 0 ? 0 : (2 * overlap) / total;
}

const numbersOf = (tokens: string[]): Set<string> =>
  new Set(tokens.filter((token) => /^\d+$/.test(token)));

/**
 * Similarity of two already normalized names, 0 to 1: half character bigrams, half shared words.
 * When both names carry numbers (sizes, SPF) and the numbers differ, the score is capped below the
 * automatic threshold, because "50 ml" and "150 ml" are different products.
 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a === '' || b === '') return 0;
  const ta = a.split(' ');
  const tb = b.split(' ');
  const setB = new Set(tb);
  const shared = new Set(ta.filter((token) => setB.has(token))).size;
  const containment = shared / Math.min(new Set(ta).size, setB.size);
  const score = 0.5 * diceCoefficient(a, b) + 0.5 * containment;

  const na = numbersOf(ta);
  const nb = numbersOf(tb);
  const bothHaveNumbers = na.size > 0 && nb.size > 0;
  const sameNumbers = na.size === nb.size && [...na].every((n) => nb.has(n));
  return bothHaveNumbers && !sameNumbers ? Math.min(score, 0.7) : score;
}
