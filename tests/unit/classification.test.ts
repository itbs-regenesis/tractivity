import { describe, expect, it } from 'vitest';
import {
  type ClassRule,
  type Condition,
  classifyStore,
  coerceVariableValue,
  evaluateCondition,
  type StoreClass,
  type StoreVariableDef,
  validateRule,
  variableKeyFromLabel,
} from '@/domain/classification';

const rule = (
  id: string,
  name: string,
  match: 'ALL' | 'ANY',
  conditions: Condition[],
): ClassRule => ({
  id,
  name,
  match,
  conditions,
  isActive: true,
});

const classes: StoreClass[] = [
  {
    code: 'S',
    label: 'S',
    rank: 40,
    isDefault: false,
    isActive: true,
    rules: [
      rule('s1', 'Mal besar yang ramai', 'ALL', [
        { variable: 'lokasi', op: 'contains', value: 'ciputra' },
        { variable: 'traffic', op: 'gt', value: 250 },
        { variable: 'unit', op: 'gte', value: 100 },
      ]),
    ],
  },
  {
    code: 'A',
    label: 'A',
    rank: 30,
    isDefault: false,
    isActive: true,
    rules: [rule('a1', 'Ramai', 'ANY', [{ variable: 'traffic', op: 'gte', value: 150 }])],
  },
  { code: 'B', label: 'B', rank: 20, isDefault: false, isActive: true, rules: [] },
  { code: 'C', label: 'C', rank: 10, isDefault: true, isActive: true, rules: [] },
];

describe('conditions', () => {
  it('compares numbers, text and lists, and says "unknown" for a missing value', () => {
    expect(evaluateCondition({ variable: 'a', op: 'gt', value: 5 }, { a: 6 })).toBe(true);
    expect(evaluateCondition({ variable: 'a', op: 'gt', value: 5 }, { a: 5 })).toBe(false);
    expect(evaluateCondition({ variable: 'a', op: 'lte', value: 5 }, { a: 5 })).toBe(true);
    expect(
      evaluateCondition({ variable: 'a', op: 'eq', value: 'Mal Ciputra' }, { a: ' mal ciputra ' }),
    ).toBe(true);
    expect(evaluateCondition({ variable: 'a', op: 'in', value: ['x', 'y'] }, { a: 'Y' })).toBe(
      true,
    );
    expect(evaluateCondition({ variable: 'a', op: 'neq', value: true }, { a: false })).toBe(true);
    expect(evaluateCondition({ variable: 'a', op: 'gt', value: 5 }, { a: null })).toBeNull();
    expect(evaluateCondition({ variable: 'a', op: 'gt', value: 5 }, {})).toBeNull();
    expect(evaluateCondition({ variable: 'a', op: 'gt', value: 5 }, { a: 'banyak' })).toBeNull();
  });
});

describe('classifying a store', () => {
  it('puts a store in the best class whose rule matches, and says which rule', () => {
    const result = classifyStore(classes, {
      lokasi: 'Mal Ciputra Jakarta',
      traffic: 300,
      unit: 120,
    });
    expect(result.classCode).toBe('S');
    expect(result.ruleName).toBe('Mal besar yang ramai');
  });

  it('falls to the next class when the best one fails, and to the default when none matches', () => {
    expect(
      classifyStore(classes, { lokasi: 'Mal Ciputra', traffic: 300, unit: 50 }).classCode,
    ).toBe('A');
    expect(classifyStore(classes, { lokasi: 'Ruko', traffic: 80, unit: 10 }).classCode).toBe('C');
    expect(classifyStore(classes, { lokasi: 'Ruko', traffic: 80, unit: 10 }).ruleName).toBeNull();
  });

  it('never classifies on a missing value: the rule does not match', () => {
    // no unit sold yet: the S rule cannot be told, so the store is not S
    const result = classifyStore(classes, { lokasi: 'Mal Ciputra', traffic: 400 });
    expect(result.classCode).toBe('A');
    const s = result.trace.find((t) => t.classCode === 'S');
    expect(s?.rules[0]?.matched).toBe(false);
    expect(s?.rules[0]?.conditions.map((c) => c.result)).toEqual([true, true, null]);
  });

  it('ignores a rule or a class that is switched off', () => {
    const off = classes.map((c) => ({
      ...c,
      rules: c.rules.map((r) => ({ ...r, isActive: false })),
    }));
    expect(classifyStore(off, { traffic: 900 }).classCode).toBe('C');
    const noS = classes.map((c) => (c.code === 'S' ? { ...c, isActive: false } : c));
    expect(classifyStore(noS, { lokasi: 'Mal Ciputra', traffic: 300, unit: 120 }).classCode).toBe(
      'A',
    );
  });

  it('has no class at all when there are no classes', () => {
    expect(classifyStore([], { traffic: 5 }).classCode).toBeNull();
  });
});

describe('writing a rule', () => {
  const variables: StoreVariableDef[] = [
    {
      key: 'traffic',
      label: 'Traffic',
      kind: 'NUMBER',
      unit: null,
      choices: [],
      source: 'MANUAL',
      sourceConfig: {},
      isActive: true,
    },
    {
      key: 'tipe',
      label: 'Tipe',
      kind: 'CHOICE',
      unit: null,
      choices: ['Mal', 'Ruko'],
      source: 'MANUAL',
      sourceConfig: {},
      isActive: true,
    },
  ];

  it('accepts a sound rule', () => {
    expect(
      validateRule(
        {
          name: 'Ramai',
          match: 'ALL',
          conditions: [
            { variable: 'traffic', op: 'gt', value: 100 },
            { variable: 'tipe', op: 'in', value: ['Mal'] },
          ],
        },
        variables,
      ),
    ).toEqual([]);
  });

  it('refuses an unknown variable, an operator that does not fit and a value of the wrong type', () => {
    const issues = validateRule(
      {
        name: 'x',
        match: 'ANY',
        conditions: [
          { variable: 'nama_toko', op: 'gt', value: 1 },
          { variable: 'tipe', op: 'gt', value: 1 },
          { variable: 'traffic', op: 'gt', value: 'banyak' as unknown as number },
          { variable: 'tipe', op: 'eq', value: 'Kios' },
        ],
      },
      variables,
    );
    const text = issues.map((i) => `${i.path}:${i.message}`);
    expect(text).toContain('name:too_short');
    expect(text).toContain('conditions.0.variable:unknown_variable');
    expect(text).toContain('conditions.1.op:invalid_operator');
    expect(text).toContain('conditions.2.value:invalid');
    expect(text).toContain('conditions.3.value:invalid');
  });

  it('needs at least one condition', () => {
    expect(validateRule({ name: 'Kosong', match: 'ALL', conditions: [] }, variables)).toEqual([
      { path: 'conditions', message: 'required' },
    ]);
  });
});

describe('values and keys', () => {
  it('cleans a typed value by its kind', () => {
    expect(coerceVariableValue({ kind: 'NUMBER', choices: [] }, 12)).toBe(12);
    expect(coerceVariableValue({ kind: 'NUMBER', choices: [] }, '12')).toBeUndefined();
    expect(coerceVariableValue({ kind: 'TEXT', choices: [] }, '  Mal  ')).toBe('Mal');
    expect(coerceVariableValue({ kind: 'CHOICE', choices: ['a'] }, 'b')).toBeUndefined();
    expect(coerceVariableValue({ kind: 'BOOLEAN', choices: [] }, null)).toBeNull();
  });

  it('makes a key from a label', () => {
    expect(variableKeyFromLabel('A?!')).toBe('variabel');
    expect(variableKeyFromLabel('Penjualan per hari (juta)')).toBe('penjualan_per_hari_juta');
  });
});
