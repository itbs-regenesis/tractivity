/**
 * Store classification (D127): a store belongs to a class (S, A, B, C or whatever the Manager
 * defines) according to rules the Manager writes. The rules compare VARIABLES of the store, which
 * are also the Manager's to define: a number typed in by hand (the mall, the sales in a day), or one
 * the system measures (the average visitors of the DA's Data Traffic, the units sold per day, the
 * score of the last scorecard). The engine is pure: it knows nothing of the database.
 */

export const STORE_VARIABLE_KINDS = ['NUMBER', 'TEXT', 'CHOICE', 'BOOLEAN'] as const;
export type StoreVariableKind = (typeof STORE_VARIABLE_KINDS)[number];

/** Where the value of a variable comes from. MANUAL values are typed in; the others are measured. */
export const STORE_VARIABLE_SOURCES = [
  'MANUAL',
  'TRAFFIC_VISITORS_AVG',
  'UNITS_PER_DAY_AVG',
  'SCORECARD_SCORE',
  'SCORECARD_FIELD',
  /** Read from the store master data (name, city, region): never typed, always current (R6). */
  'OUTLET_ATTRIBUTE',
] as const;

/** Which fact of the store master data an OUTLET_ATTRIBUTE variable reads. */
export const OUTLET_ATTRIBUTES = ['name', 'guardian_name', 'city', 'region'] as const;
export type OutletAttribute = (typeof OUTLET_ATTRIBUTES)[number];
export type StoreVariableSource = (typeof STORE_VARIABLE_SOURCES)[number];

export const CONDITION_OPS = ['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'in', 'contains'] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export type VariableValue = number | string | boolean | null;
export type VariableValues = Record<string, VariableValue>;

export type ConditionValue = number | string | boolean | string[];
export type Condition = { variable: string; op: ConditionOp; value: ConditionValue };
export type ClassRule = {
  id: string;
  name: string;
  /** ALL: every condition must hold. ANY: one is enough. */
  match: 'ALL' | 'ANY';
  conditions: Condition[];
  isActive: boolean;
};
export type StoreClass = {
  code: string;
  label: string;
  /** Higher is better: S is above A. The best class whose rules match wins. */
  rank: number;
  /** The class of a store no rule matches (usually the lowest). At most one. */
  isDefault: boolean;
  isActive: boolean;
  rules: ClassRule[];
};

export type StoreVariableDef = {
  key: string;
  label: string;
  kind: StoreVariableKind;
  unit: string | null;
  choices: string[];
  source: StoreVariableSource;
  sourceConfig: {
    days?: number | undefined;
    fieldKey?: string | undefined;
    attribute?: OutletAttribute | undefined;
  };
  isActive: boolean;
};

export const OP_LABEL: Record<ConditionOp, string> = {
  gt: 'lebih dari',
  gte: 'minimal',
  lt: 'kurang dari',
  lte: 'maksimal',
  eq: 'sama dengan',
  neq: 'tidak sama dengan',
  in: 'salah satu dari',
  contains: 'memuat',
};

/** The operators that make sense for a kind of variable. */
export function opsFor(kind: StoreVariableKind): ConditionOp[] {
  switch (kind) {
    case 'NUMBER':
      return ['gt', 'gte', 'lt', 'lte', 'eq', 'neq'];
    case 'BOOLEAN':
      return ['eq', 'neq'];
    case 'CHOICE':
      return ['eq', 'neq', 'in'];
    case 'TEXT':
      return ['eq', 'neq', 'contains', 'in'];
  }
}

/**
 * Does the condition hold for these values? `null` means it cannot be told because the store has no
 * value for that variable: a store is never put in a class on a guess.
 */
export function evaluateCondition(condition: Condition, values: VariableValues): boolean | null {
  const actual = values[condition.variable];
  if (actual === undefined || actual === null) return null;
  const { op, value } = condition;
  switch (op) {
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      if (typeof actual !== 'number' || typeof value !== 'number') return null;
      if (op === 'gt') return actual > value;
      if (op === 'gte') return actual >= value;
      if (op === 'lt') return actual < value;
      return actual <= value;
    }
    case 'eq':
      return sameValue(actual, value);
    case 'neq':
      return !sameValue(actual, value);
    case 'in':
      return Array.isArray(value) && value.some((item) => sameValue(actual, item));
    case 'contains':
      return (
        typeof actual === 'string' &&
        typeof value === 'string' &&
        actual.toLowerCase().includes(value.toLowerCase())
      );
  }
}

function sameValue(actual: Exclude<VariableValue, null>, expected: ConditionValue): boolean {
  if (typeof actual === 'string' && typeof expected === 'string') {
    return actual.trim().toLowerCase() === expected.trim().toLowerCase();
  }
  return actual === expected;
}

export type RuleTrace = {
  ruleId: string;
  ruleName: string;
  matched: boolean;
  conditions: Array<{ condition: Condition; actual: VariableValue; result: boolean | null }>;
};

export type Classification = {
  /** The class code, or null when there are no classes at all. */
  classCode: string | null;
  /** The rule that put the store in the class, or null for the default class. */
  ruleName: string | null;
  /** Every rule looked at, best class first, so the screen can say why. */
  trace: Array<{ classCode: string; rules: RuleTrace[] }>;
};

export function evaluateRule(rule: ClassRule, values: VariableValues): RuleTrace {
  const conditions = rule.conditions.map((condition) => ({
    condition,
    actual: values[condition.variable] ?? null,
    result: evaluateCondition(condition, values),
  }));
  const matched =
    conditions.length > 0 &&
    (rule.match === 'ALL'
      ? conditions.every((c) => c.result === true)
      : conditions.some((c) => c.result === true));
  return { ruleId: rule.id, ruleName: rule.name, matched, conditions };
}

/**
 * The best class (highest rank) with an active rule that matches; the default class when none does.
 * A class without rules can only be the default.
 */
export function classifyStore(
  classes: readonly StoreClass[],
  values: VariableValues,
): Classification {
  const ordered = classes.filter((c) => c.isActive).sort((a, b) => b.rank - a.rank);
  const trace: Classification['trace'] = [];
  let winner: { classCode: string; ruleName: string } | null = null;
  for (const storeClass of ordered) {
    const rules = storeClass.rules
      .filter((rule) => rule.isActive)
      .map((rule) => evaluateRule(rule, values));
    trace.push({ classCode: storeClass.code, rules });
    if (!winner) {
      const hit = rules.find((rule) => rule.matched);
      if (hit) winner = { classCode: storeClass.code, ruleName: hit.ruleName };
    }
  }
  if (winner) return { classCode: winner.classCode, ruleName: winner.ruleName, trace };
  const fallback = ordered.find((c) => c.isDefault);
  return { classCode: fallback?.code ?? null, ruleName: null, trace };
}

export type RuleIssue = { path: string; message: string };

/** Checks a rule before it is saved: known variables, operators that fit, values of the right type. */
export function validateRule(
  rule: Pick<ClassRule, 'name' | 'match' | 'conditions'>,
  variables: readonly StoreVariableDef[],
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (rule.name.trim().length < 2) issues.push({ path: 'name', message: 'too_short' });
  if (rule.conditions.length === 0) issues.push({ path: 'conditions', message: 'required' });
  if (rule.conditions.length > 12) issues.push({ path: 'conditions', message: 'too_many' });
  rule.conditions.forEach((condition, index) => {
    const here = `conditions.${index}`;
    const variable = variables.find((v) => v.key === condition.variable && v.isActive);
    if (!variable) {
      issues.push({ path: `${here}.variable`, message: 'unknown_variable' });
      return;
    }
    if (!opsFor(variable.kind).includes(condition.op)) {
      issues.push({ path: `${here}.op`, message: 'invalid_operator' });
      return;
    }
    const { op, value } = condition;
    if (op === 'in') {
      if (!Array.isArray(value) || value.length === 0) {
        issues.push({ path: `${here}.value`, message: 'required' });
      } else if (
        variable.kind === 'CHOICE' &&
        value.some((item) => !variable.choices.includes(item))
      ) {
        issues.push({ path: `${here}.value`, message: 'invalid' });
      }
      return;
    }
    if (variable.kind === 'NUMBER' && (typeof value !== 'number' || !Number.isFinite(value))) {
      issues.push({ path: `${here}.value`, message: 'invalid' });
    } else if (variable.kind === 'BOOLEAN' && typeof value !== 'boolean') {
      issues.push({ path: `${here}.value`, message: 'invalid' });
    } else if (
      (variable.kind === 'TEXT' || variable.kind === 'CHOICE') &&
      (typeof value !== 'string' || value.trim() === '')
    ) {
      issues.push({ path: `${here}.value`, message: 'invalid' });
    } else if (
      variable.kind === 'CHOICE' &&
      typeof value === 'string' &&
      !variable.choices.includes(value)
    ) {
      issues.push({ path: `${here}.value`, message: 'invalid' });
    }
  });
  return issues;
}

/** A variable value as typed or measured, checked against its kind. Returns the clean value. */
export function coerceVariableValue(
  def: Pick<StoreVariableDef, 'kind' | 'choices'>,
  raw: unknown,
): VariableValue | undefined {
  if (raw === null || raw === '') return null;
  switch (def.kind) {
    case 'NUMBER':
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
    case 'BOOLEAN':
      return typeof raw === 'boolean' ? raw : undefined;
    case 'TEXT':
      return typeof raw === 'string' && raw.trim().length <= 200 ? raw.trim() : undefined;
    case 'CHOICE':
      return typeof raw === 'string' && def.choices.includes(raw) ? raw : undefined;
  }
}

/** A key for a variable the Manager adds: lowercase letters, digits and underscores. */
export function variableKeyFromLabel(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  // a key has at least two characters (database check); "A?!" would leave only one
  return slug.length >= 2 ? slug : 'variabel';
}

/** The variables read from the store master data (R6): they need no typing and never go stale. */
export const OUTLET_ATTRIBUTE_VARIABLES: StoreVariableDef[] = [
  {
    key: 'toko_nama',
    label: 'Nama toko (nama kita)',
    kind: 'TEXT',
    unit: null,
    choices: [],
    source: 'OUTLET_ATTRIBUTE',
    sourceConfig: { attribute: 'name' },
    isActive: true,
  },
  {
    key: 'toko_nama_guardian',
    label: 'Nama toko menurut Guardian',
    kind: 'TEXT',
    unit: null,
    choices: [],
    source: 'OUTLET_ATTRIBUTE',
    sourceConfig: { attribute: 'guardian_name' },
    isActive: true,
  },
  {
    key: 'toko_kota',
    label: 'Kota toko',
    kind: 'TEXT',
    unit: null,
    choices: [],
    source: 'OUTLET_ATTRIBUTE',
    sourceConfig: { attribute: 'city' },
    isActive: true,
  },
  {
    key: 'toko_wilayah',
    label: 'Wilayah toko',
    kind: 'TEXT',
    unit: null,
    choices: [],
    source: 'OUTLET_ATTRIBUTE',
    sourceConfig: { attribute: 'region' },
    isActive: true,
  },
];

/** The variables that exist from the start, because the system can measure them (D127). */
export const BUILTIN_VARIABLES: StoreVariableDef[] = [
  {
    key: 'traffic_pengunjung_rata',
    label: 'Rata-rata pengunjung toko per hari (Data Traffic DA)',
    kind: 'NUMBER',
    unit: 'orang per hari',
    choices: [],
    source: 'TRAFFIC_VISITORS_AVG',
    sourceConfig: { days: 30 },
    isActive: true,
  },
  {
    key: 'unit_terjual_rata',
    label: 'Rata-rata unit terjual per hari kerja',
    kind: 'NUMBER',
    unit: 'unit per hari',
    choices: [],
    source: 'UNITS_PER_DAY_AVG',
    sourceConfig: { days: 30 },
    isActive: true,
  },
  {
    key: 'skor_scorecard',
    label: 'Skor scorecard terakhir',
    kind: 'NUMBER',
    unit: 'persen',
    choices: [],
    source: 'SCORECARD_SCORE',
    sourceConfig: {},
    isActive: true,
  },
  {
    key: 'traffic_weekday_estimasi',
    label: 'Estimasi traffic weekday (scorecard terakhir)',
    kind: 'NUMBER',
    unit: 'orang per hari',
    choices: [],
    source: 'SCORECARD_FIELD',
    sourceConfig: { fieldKey: 'traffic_weekday' },
    isActive: true,
  },
  {
    key: 'traffic_weekend_estimasi',
    label: 'Estimasi traffic weekend (scorecard terakhir)',
    kind: 'NUMBER',
    unit: 'orang per hari',
    choices: [],
    source: 'SCORECARD_FIELD',
    sourceConfig: { fieldKey: 'traffic_weekend' },
    isActive: true,
  },
  ...OUTLET_ATTRIBUTE_VARIABLES,
];

/** The classes that exist from the start, with no rules: the Manager writes those (D127). */
export const DEFAULT_CLASSES: Array<Pick<StoreClass, 'code' | 'label' | 'rank' | 'isDefault'>> = [
  { code: 'S', label: 'Kelas S (tertinggi)', rank: 40, isDefault: false },
  { code: 'A', label: 'Kelas A', rank: 30, isDefault: false },
  { code: 'B', label: 'Kelas B', rank: 20, isDefault: false },
  { code: 'C', label: 'Kelas C', rank: 10, isDefault: true },
];
