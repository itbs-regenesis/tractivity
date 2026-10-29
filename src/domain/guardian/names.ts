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
 * True when two normalized names carry exactly the same numbers (sizes, SPF, outlet numbers).
 * "50 ml" and "50ml" both normalize to the tokens 50 and ml, so the spelling does not matter;
 * "50 ml" and "150 ml", "mall 1" and "mall 2", or a name with a size and one without, differ.
 */
export function sameNumbers(a: string, b: string): boolean {
  const na = numbersOf(a.split(' '));
  const nb = numbersOf(b.split(' '));
  return na.size === nb.size && [...na].every((n) => nb.has(n));
}

/**
 * The words that tell two normalized names apart: those in the first and not the second, and the
 * other way round. The confirmation screen highlights them ("NDS" against "COS", "50" against "150").
 */
export function distinctTokens(a: string, b: string): { report: string[]; master: string[] } {
  const ta = new Set(a.split(' ').filter(Boolean));
  const tb = new Set(b.split(' ').filter(Boolean));
  return {
    report: [...ta].filter((token) => !tb.has(token)),
    master: [...tb].filter((token) => !ta.has(token)),
  };
}

/**
 * A short word made of a longer word's letters in order, starting with the same letter: "cnth"
 * for "contoh". At
 * least four letters, so a variant code such as "cos" or "nds" is never read as a short form of
 * some other word.
 */
export function isAbbreviation(short: string, long: string): boolean {
  if (short.length < 4 || short.length >= long.length) return false;
  if (!/^[a-z]+$/.test(short) || !/^[a-z]+$/.test(long) || short[0] !== long[0]) return false;
  let at = 0;
  for (const letter of long) if (letter === short[at]) at += 1;
  return at === short.length;
}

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
  const setA = new Set(ta);
  const setB = new Set(tb);
  const exact = [...setA].filter((token) => setB.has(token)).length;
  // a short form of a word on the other side counts for three quarters of a shared word
  const restA = [...setA].filter((token) => !setB.has(token));
  const restB = [...setB].filter((token) => !setA.has(token));
  const shortForms = restA.filter((x) =>
    restB.some((y) => isAbbreviation(x, y) || isAbbreviation(y, x)),
  ).length;
  const containment = Math.min(1, (exact + 0.75 * shortForms) / Math.min(setA.size, setB.size));
  const score = 0.5 * diceCoefficient(a, b) + 0.5 * containment;

  const na = numbersOf(ta);
  const nb = numbersOf(tb);
  if (na.size > 0 && nb.size > 0 && !sameNumbers(a, b)) return Math.min(score, 0.7);
  // a size on one side only ("micellar water" against "micellar water 250 ml"): never certain
  if (na.size !== nb.size) return Math.min(score, 0.85);
  return score;
}
