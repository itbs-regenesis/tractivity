import { type NameKind, normalizeName, similarity } from './names';

/** At or above this score (and clearly ahead of the runner up) a name is matched without asking. */
export const AUTO_MATCH_SCORE = 0.9;
/** At or above this score the name is offered for confirmation. Below it there is no match. */
export const SUGGEST_SCORE = 0.55;
/** The winner must beat the runner up by this much to be matched automatically. */
const CLEAR_MARGIN = 0.05;

export type NameCandidate = { id: string; name: string };
export type Suggestion = { id: string; name: string; score: number };

export type MatchStatus =
  /** Same name after normalization, or a stored alias. No question asked. */
  | 'exact'
  /** Close enough and clearly ahead of the runner up. */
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

/**
 * Matches one name from the report to the master data. `aliases` maps a normalized report name to
 * the id a person confirmed earlier, so next month's file matches by itself.
 */
export function matchName(
  raw: string,
  kind: NameKind,
  candidates: ReadonlyArray<NameCandidate>,
  aliases: ReadonlyMap<string, string>,
): MatchResult {
  const key = normalizeName(raw, kind);
  const aliased = aliases.get(key);
  if (aliased && candidates.some((c) => c.id === aliased)) {
    return { status: 'exact', id: aliased, score: 1, suggestions: [] };
  }

  const scored = candidates
    .map((c) => ({ id: c.id, name: c.name, score: similarity(key, normalizeName(c.name, kind)) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const best = scored[0];
  const runnerUp = scored[1];
  const suggestions = scored.filter((s) => s.score >= SUGGEST_SCORE - 0.15).slice(0, 3);

  if (!best || key === '') return { status: 'none', id: null, score: 0, suggestions: [] };
  if (best.score >= 1) return { status: 'exact', id: best.id, score: 1, suggestions: [] };
  if (best.score >= AUTO_MATCH_SCORE && best.score - (runnerUp?.score ?? 0) >= CLEAR_MARGIN) {
    return { status: 'auto', id: best.id, score: best.score, suggestions: [] };
  }
  if (best.score >= SUGGEST_SCORE) {
    return { status: 'confirm', id: null, score: best.score, suggestions };
  }
  return { status: 'none', id: null, score: best.score, suggestions };
}
