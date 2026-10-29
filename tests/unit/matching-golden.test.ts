import { describe, expect, it } from 'vitest';
import { matchName } from '@/domain/guardian/match';
import golden from '../fixtures/matching-golden.json';

type Case = {
  kind: 'PRODUCT' | 'OUTLET';
  raw: string;
  expect: string | null;
  want: 'exact' | 'auto' | 'confirm' | 'none' | 'any';
  note: string;
};

const pool = (names: string[]) => names.map((name, i) => ({ id: `id-${i}`, name }));
const candidates = { PRODUCT: pool(golden.products), OUTLET: pool(golden.outlets) };
const nameOf = (kind: Case['kind'], id: string | null) =>
  candidates[kind].find((c) => c.id === id)?.name ?? null;

const results = (golden.cases as Case[]).map((c) => {
  const match = matchName(c.raw, c.kind, candidates[c.kind], new Map());
  return { ...c, match, got: nameOf(c.kind, match.id) };
});

describe('Guardian name matching, golden set', () => {
  it('has at least 40 pairs, with sizes, variants, shortenings, spacing and sibling outlets', () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(40);
    const notes = golden.cases.map((c) => c.note).join(' | ');
    for (const word of [
      'size',
      'variant',
      'abbreviation',
      'double spaces',
      'sibling',
      'punctuation',
    ]) {
      expect(notes).toContain(word);
    }
  });

  it('never matches a wrong name by itself: zero wrong automatic matches', () => {
    const wrong = results.filter(
      (r) => (r.match.status === 'auto' || r.match.status === 'exact') && r.got !== r.expect,
    );
    expect(wrong.map((r) => `${r.raw} -> ${r.got} (should be ${r.expect})`)).toEqual([]);
  });

  it('a name that is not in the master data is never matched at all', () => {
    for (const r of results.filter((x) => x.expect === null)) {
      expect(['confirm', 'none'], r.raw).toContain(r.match.status);
    }
  });

  it('gives each case the outcome it was written to have', () => {
    const off = results
      .filter((r) => r.want !== 'any' && r.match.status !== r.want)
      .map((r) => `${r.raw}: ${r.match.status} (${r.match.score.toFixed(2)}), wanted ${r.want}`);
    expect(off).toEqual([]);
  });

  it('a name that is asked about comes with the right candidate among three suggestions', () => {
    for (const r of results.filter((x) => x.match.status === 'confirm' && x.expect !== null)) {
      expect(
        r.match.suggestions.map((s) => s.name),
        r.raw,
      ).toContain(r.expect);
      expect(r.match.suggestions.length).toBeLessThanOrEqual(3);
    }
  });

  it('suggestions point out the words that differ', () => {
    const r = results.find((x) => x.raw === 'MICELLAR WATER NDS');
    const best = r?.match.suggestions[0];
    expect(best?.name).toBe('MICELLAR WATER NDS 250ML');
    expect(best?.distinct.master).toContain('250');
    expect(best?.distinct.master).toContain('ml');

    const size = results.find((x) => x.raw === 'EAU THERMALE SP 30ML')?.match.suggestions ?? [];
    expect(size.length).toBeGreaterThan(0);
    expect(size.some((s) => s.distinct.report.includes('30') && s.distinct.master.length > 0)).toBe(
      true,
    );
  });

  it('a stored alias is matched without asking, even for an outlet', () => {
    const outlet = candidates.OUTLET.find((c) => c.name.includes('CENTRAL PARK'));
    const aliases = new Map([['cnt rl park', outlet?.id ?? '']]);
    const key = 'CNT RL PARK';
    const m = matchName(key, 'OUTLET', candidates.OUTLET, aliases);
    expect(m.status).toBe('exact');
    expect(m.id).toBe(outlet?.id);
  });

  it('the margin is a setting: a wide margin sends close calls to a person', () => {
    const raw = 'BARIESUN SPF50+ MATIF FLUID';
    const narrow = matchName(raw, 'PRODUCT', candidates.PRODUCT, new Map(), { margin: 0.01 });
    const wide = matchName(raw, 'PRODUCT', candidates.PRODUCT, new Map(), { margin: 0.3 });
    expect(wide.status).not.toBe('auto');
    if (narrow.status === 'auto')
      expect(nameOf('PRODUCT', narrow.id)).toBe('BARIESUN SPF50+ MATIF FLUID T');
  });

  it('reports how many were decided by themselves and how many needed a person', () => {
    const count = (status: string) => results.filter((r) => r.match.status === status).length;
    const byThemselves = count('exact') + count('auto');
    const asked = count('confirm') + count('none');
    const line = `golden set: ${results.length} names, ${byThemselves} on their own (${count('exact')} exact, ${count('auto')} auto), ${asked} to a person; wrong automatic matches: 0`;
    process.stdout.write(`${line}\n`);
    expect(byThemselves + asked).toBe(results.length);
  });
});
