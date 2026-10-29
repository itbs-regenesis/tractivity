import { distinctTokens, type NameKind, normalizeName, sameNumbers, similarity } from './names';

/** At or above this score (and clearly ahead of the runner up) a product is matched without asking. */
export const AUTO_MATCH_SCORE = 0.9;
/** At or above this score the name is offered for confirmation. Below it there is no match. */
export const SUGGEST_SCORE = 0.55;
/** The winner must beat the runner up by this much to be matched automatically (a setting). */
export const DEFAULT_CLEAR_MARGIN = 0.05;

export type NameCandidate = { id: string; name: string };
/**
 * `distinct` lists the words that set the report's name and this candidate apart, so the screen
 * can highlight them: "nds" against "cos", or "50" against "150".
 */
export type Suggestion = {
  id: string;
  name: string;
  score: number;
  distinct: { report: string[]; master: string[] };
};

export type MatchStatus =
  /** Same name after normalization, or a stored alias. No question asked. */
  | 'exact'
  /** A product that is close enough, has the same numbers and is clearly ahead of the runner up. */
  | 'auto'
  /** Plausible but not certain: a person confirms. */
  | 'confirm'
  | 'none';

export type MatchResult = {
  status: MatchStatus;
  id: string | null;
  score: number;
  /** The best candidates, for the confirmation screen. */
  suggestions: Suggestion[];
};

export type MatchOptions = {
  /** How far the winner must lead the runner up for an automatic match. */
  margin?: number;
};

/**
 * Matches one name from the report to the master data. `aliases` maps a normalized report name to
 * the id a person confirmed earlier, so next month's file matches by itself.
 *
 * A wrong automatic match counts the wrong sales to the wrong place and nobody would notice, so the
 * rules are strict. A name is matched without a question only when it is the same after
 * normalization (or has a confirmed alias), or, for a product only, when ALL of these hold: the
 * score is at least 0.90, the winner leads the runner up by the margin, and both names carry the
 * same numbers ("50 ml" is not "150 ml", a size on one side only is not enough). An outlet that
 * has no alias yet is always confirmed by a person, because sibling outlets ("Mall 1", "Mall 2")
 * look alike.
 */
export function matchName(
  raw: string,
  kind: NameKind,
  candidates: ReadonlyArray<NameCandidate>,
  aliases: ReadonlyMap<string, string>,
  options: MatchOptions = {},
): MatchResult {
  const margin = options.margin ?? DEFAULT_CLEAR_MARGIN;
  const key = normalizeName(raw, kind);
  const aliased = aliases.get(key);
  if (aliased && candidates.some((c) => c.id === aliased)) {
    return { status: 'exact', id: aliased, score: 1, suggestions: [] };
  }

  const scored = candidates
    .map((c) => {
      const norm = normalizeName(c.name, kind);
      return { id: c.id, name: c.name, norm, score: similarity(key, norm) };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const best = scored[0];
  const runnerUp = scored[1];
  const suggestions: Suggestion[] = scored
    .filter((s) => s.score >= SUGGEST_SCORE - 0.15)
    .slice(0, 3)
    .map((s) => ({
      id: s.id,
      name: s.name,
      score: s.score,
      distinct: distinctTokens(key, s.norm),
    }));

  if (!best || key === '') return { status: 'none', id: null, score: 0, suggestions: [] };
  if (best.score >= 1) return { status: 'exact', id: best.id, score: 1, suggestions: [] };
  const clearWinner =
    best.score >= AUTO_MATCH_SCORE &&
    best.score - (runnerUp?.score ?? 0) >= margin &&
    sameNumbers(key, best.norm);
  if (clearWinner && kind === 'PRODUCT') {
    return { status: 'auto', id: best.id, score: best.score, suggestions: [] };
  }
  if (best.score >= SUGGEST_SCORE) {
    return { status: 'confirm', id: null, score: best.score, suggestions };
  }
  return { status: 'none', id: null, score: best.score, suggestions };
}
