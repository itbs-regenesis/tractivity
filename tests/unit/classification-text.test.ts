import { describe, expect, it } from 'vitest';
import { type ClassRule, classifyStore, type StoreClass } from '@/domain/classification';
import {
  describeRule,
  explainSentence,
  formatNumberId,
  HOW_IT_WORKS,
  plainValue,
  plainValues,
  showValueText,
  whyNotMatched,
} from '@/domain/classification-text';

const labels = (key: string) => ({
  label: key === 'traffic' ? 'Pengunjung per hari' : key === 'kota' ? 'Kota toko' : key,
  unit: key === 'traffic' ? 'orang' : null,
});

const rule = (id: string, name: string, conditions: ClassRule['conditions']): ClassRule => ({
  id,
  name,
  match: 'ALL',
  conditions,
  isActive: true,
});

const classes: StoreClass[] = [
  {
    code: 'A',
    label: 'A',
    rank: 20,
    isDefault: false,
    isActive: true,
    rules: [
      rule('a1', 'Bandung ramai', [
        { variable: 'kota', op: 'eq', value: 'Bandung' },
        { variable: 'traffic', op: 'gte', value: 1250 },
      ]),
    ],
  },
  { code: 'C', label: 'C', rank: 10, isDefault: true, isActive: true, rules: [] },
];

describe('number and value text', () => {
  it('groups thousands with dots and keeps a decimal comma', () => {
    expect(formatNumberId(1234567)).toBe('1.234.567');
    expect(formatNumberId(12.5)).toBe('12,5');
    expect(formatNumberId(-1500)).toBe('-1.500');
    expect(formatNumberId(0)).toBe('0');
  });

  it('prints any shape of value as text and never throws', () => {
    expect(showValueText(null)).toBe('-');
    expect(showValueText(undefined)).toBe('-');
    expect(showValueText(true)).toBe('ya');
    expect(showValueText(1250, 'orang')).toBe('1.250 orang');
    expect(showValueText(Number.NaN)).toBe('-');
    expect(showValueText('')).toBe('-');
    expect(showValueText(['a', 'b'])).toBe('a, b');
    expect(showValueText({ a: 1 })).toBe('{"a":1}');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(showValueText(circular)).toBe('-');
  });

  it('reduces a value to what the contract allows', () => {
    expect(plainValue({ a: 1 })).toBe('{"a":1}');
    expect(plainValue(Number.POSITIVE_INFINITY)).toBeNull();
    expect(plainValue(7)).toBe(7);
    expect(plainValues({ a: 1, b: null, c: 'x' })).toEqual({ a: 1, b: null, c: 'x' });
  });
});

describe('describing rules', () => {
  it('joins the conditions the way the rule reads them', () => {
    expect(describeRule(classes[0]?.rules[0] as ClassRule, labels)).toBe(
      'Kota toko sama dengan Bandung dan Pengunjung per hari minimal 1.250 orang',
    );
  });
});

describe('explaining a result', () => {
  it('names the rule and its conditions when a rule decided', () => {
    const result = classifyStore(classes, { kota: 'Bandung', traffic: 2000 });
    const text = explainSentence({ result, classes, labels, manual: null });
    expect(text).toContain('Kelas A karena aturan 1 (Bandung ramai)');
    expect(text).toContain('Kota toko');
  });

  it('says the default class applies when no rule matched', () => {
    const result = classifyStore(classes, { kota: 'Medan', traffic: 5 });
    expect(explainSentence({ result, classes, labels, manual: null })).toBe(
      'Kelas C karena tidak ada aturan yang cocok (kelas bawaan).',
    );
  });

  it('says what is wrong with a rule that did not match, and what is missing', () => {
    const result = classifyStore(classes, { kota: 'Medan' });
    const trace = result.trace[0]?.rules[0];
    if (!trace) throw new Error('no trace');
    const lines = whyNotMatched(trace, labels);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Kota toko toko ini Medan');
    expect(lines[1]).toContain('belum ada nilainya');
  });

  it('puts the manual class first and still tells what the rules say', () => {
    const result = classifyStore(classes, { kota: 'Bandung', traffic: 2000 });
    const text = explainSentence({
      result,
      classes,
      labels,
      manual: { classCode: 'C', by: 'Sigit', at: '2026-11-23' },
    });
    expect(text).toBe(
      'Kelas C, dipilih manual oleh Sigit (2026-11-23). Menurut aturan, toko ini Kelas A.',
    );
  });

  it('answers when there are no classes at all', () => {
    const result = classifyStore([], {});
    expect(explainSentence({ result, classes: [], labels, manual: null })).toContain(
      'Belum ada kelas',
    );
  });

  it('has the how it works text in plain Indonesian without dashes', () => {
    expect(HOW_IT_WORKS.length).toBeGreaterThanOrEqual(5);
    const dashes = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];
    for (const line of HOW_IT_WORKS) {
      for (const dash of dashes) expect(line.includes(dash)).toBe(false);
    }
  });
});
