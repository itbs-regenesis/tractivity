import { describe, expect, it } from 'vitest';
import {
  type PasteStore,
  type PasteVariable,
  parseNumberId,
  parsePaste,
} from '@/domain/classification-paste';

const variables: PasteVariable[] = [
  { key: 'visitors', label: 'Pengunjung', kind: 'NUMBER', choices: [] },
  { key: 'mall', label: 'Jenis mall', kind: 'CHOICE', choices: ['Premium', 'Standar'] },
  { key: 'island', label: 'Ada pulau', kind: 'BOOLEAN', choices: [] },
];
const stores: PasteStore[] = [
  { outletId: 'a', outletName: 'Guardian Plaza A' },
  { outletId: 'b', outletName: 'Guardian Plaza B' },
  { outletId: 'c', outletName: 'Kembar' },
  { outletId: 'd', outletName: 'kembar' },
];

describe('parseNumberId', () => {
  it('reads Indonesian number notation', () => {
    expect(parseNumberId('1.250')).toBe(1250);
    expect(parseNumberId('12,5')).toBe(12.5);
    expect(parseNumberId('1.250,5')).toBe(1250.5);
    expect(parseNumberId('300')).toBe(300);
    expect(parseNumberId('12.5')).toBe(12.5);
    expect(parseNumberId('abc')).toBeNull();
    expect(parseNumberId('')).toBeNull();
  });
});

describe('parsePaste', () => {
  it('follows the order of the variables when there is no header', () => {
    const r = parsePaste('Guardian Plaza A\t250\tPremium\tya', variables, stores);
    expect(r.hadHeader).toBe(false);
    expect(r.problems).toEqual([]);
    expect(r.entries.map((e) => [e.key, e.value])).toEqual([
      ['visitors', 250],
      ['mall', 'Premium'],
      ['island', true],
    ]);
  });

  it('uses the header to pick the columns', () => {
    const r = parsePaste(
      'Toko\tJenis mall\tPengunjung\nguardian plaza b\tstandar\t1.200',
      variables,
      stores,
    );
    expect(r.hadHeader).toBe(true);
    expect(r.entries.map((e) => [e.key, e.value])).toEqual([
      ['mall', 'Standar'],
      ['visitors', 1200],
    ]);
  });

  it('skips an empty cell and clears on a dash', () => {
    const r = parsePaste('Guardian Plaza A\t\t-\t', variables, stores);
    expect(r.entries.map((e) => [e.key, e.value])).toEqual([['mall', null]]);
  });

  it('reports unknown stores, duplicate names and unreadable values without stopping', () => {
    const r = parsePaste(
      ['Tidak ada\t10', 'Kembar\t10', 'Guardian Plaza A\tbanyak', 'Guardian Plaza B\t5'].join('\n'),
      variables,
      stores,
    );
    expect(r.problems.map((p) => p.line)).toEqual([1, 2, 3]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.outletId).toBe('b');
  });

  it('rejects a choice that is not on the list', () => {
    const r = parsePaste('Guardian Plaza A\t5\tMewah', variables, stores);
    expect(r.entries.map((e) => e.key)).toEqual(['visitors']);
    expect(r.problems).toHaveLength(1);
  });

  it('handles Windows line endings and blank lines', () => {
    const r = parsePaste('\r\nGuardian Plaza A\t5\r\n\r\n', variables, stores);
    expect(r.entries).toHaveLength(1);
  });
});
