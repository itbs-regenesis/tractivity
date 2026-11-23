/**
 * The classification explained in plain Indonesian (R6): how the rules are read, a sentence for
 * each store ("Kelas A karena aturan 2: Kota sama dengan Bandung dan ..."), and why a rule did not
 * match. Pure text from the pure engine's answer, so it is tested without a database or a screen.
 */
import {
  type Classification,
  type Condition,
  type ConditionValue,
  OP_LABEL,
  type StoreClass,
  type VariableValue,
  type VariableValues,
} from './classification';

/** What a person is told about the order of evaluation, before any store is looked at. */
export const HOW_IT_WORKS: readonly string[] = [
  'Setiap toko dinilai dari kelas tertinggi ke terendah (menurut urutan peringkat kelas).',
  'Dalam satu kelas, aturan diperiksa dari yang paling atas. Aturan berisi syarat: bila "semua syarat" harus cocok, satu syarat yang gagal membuat aturan itu gagal; bila "salah satu syarat", satu syarat yang cocok sudah cukup.',
  'Toko masuk ke kelas tertinggi yang punya aturan yang cocok. Bila dua aturan cocok, yang menang adalah aturan di kelas yang lebih tinggi; dalam kelas yang sama, aturan yang paling atas.',
  'Bila tidak ada aturan yang cocok, toko masuk ke kelas bawaan (biasanya yang terendah).',
  'Bila nilai yang dibutuhkan sebuah syarat belum ada (misalnya traffic belum pernah diisi), syarat itu tidak bisa dinilai dan dianggap belum cocok. Toko tidak pernah dimasukkan ke kelas atas dengan tebakan.',
  'Kelas manual (dipilih SPV atau Manager untuk satu toko) mengalahkan semua yang di atas, sampai dicabut.',
];

/** 1234567 becomes "1.234.567"; a fraction keeps one comma ("12,5"). */
export function formatNumberId(value: number): string {
  const [whole = '0', fraction] = String(value).split('.');
  const sign = whole.startsWith('-') ? '-' : '';
  const digits = sign ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${grouped}${fraction ? `,${fraction}` : ''}`;
}

/** Any value as text that is safe to print, whatever shape it has. Never throws, never returns an object. */
export function showValueText(value: unknown, unit?: string | null): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? 'ya' : 'tidak';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '-';
    return `${formatNumberId(value)}${unit ? ` ${unit}` : ''}`;
  }
  if (typeof value === 'string') return value === '' ? '-' : value;
  if (Array.isArray(value)) return value.map((item) => showValueText(item)).join(', ');
  try {
    return JSON.stringify(value);
  } catch {
    return '-';
  }
}

/** A value reduced to what the contract allows (a number, text, yes or no, or nothing). */
export function plainValue(value: unknown): VariableValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  return showValueText(value);
}

export type VariableLabels = (key: string) => { label: string; unit: string | null };

const expectedText = (value: ConditionValue, unit: string | null): string =>
  Array.isArray(value) ? value.join(' atau ') : showValueText(value, unit);

/** One condition as a phrase: "Kota sama dengan Bandung". */
export function describeCondition(condition: Condition, labels: VariableLabels): string {
  const { label, unit } = labels(condition.variable);
  return `${label} ${OP_LABEL[condition.op]} ${expectedText(condition.value, unit)}`;
}

type RuleLike = { name: string; match: 'ALL' | 'ANY'; conditions: readonly Condition[] };

/** The conditions of a rule joined the way the rule reads them: "... dan ..." or "... atau ...". */
export function describeRule(rule: RuleLike, labels: VariableLabels): string {
  const joiner = rule.match === 'ALL' ? ' dan ' : ' atau ';
  return rule.conditions.map((c) => describeCondition(c, labels)).join(joiner);
}

type TraceRule = Classification['trace'][number]['rules'][number];

/** Why a rule did not match, one phrase per condition that failed or could not be judged. */
export function whyNotMatched(trace: TraceRule, labels: VariableLabels): string[] {
  const reasons: string[] = [];
  for (const c of trace.conditions) {
    if (c.result === true) continue;
    const { label, unit } = labels(c.condition.variable);
    if (c.result === null) {
      reasons.push(`${label}: belum ada nilainya, jadi syarat tidak bisa dinilai`);
    } else {
      reasons.push(
        `${label} toko ini ${showValueText(c.actual, unit)}, syaratnya ${OP_LABEL[c.condition.op]} ${expectedText(c.condition.value, unit)}`,
      );
    }
  }
  return reasons;
}

/**
 * The answer for one store in one sentence. `manual` is the class a person set, if any.
 *  - a manual class: "Kelas A, dipilih manual oleh Nama (tanggal). Menurut aturan, toko ini Kelas B."
 *  - a rule: "Kelas A karena aturan 2 (Bandung): Kota sama dengan Bandung dan ..."
 *  - the default: "Kelas C karena tidak ada aturan yang cocok (kelas bawaan)."
 *  - nothing: "Belum ada kelas ..."
 */
export function explainSentence(input: {
  result: Classification;
  classes: readonly StoreClass[];
  labels: VariableLabels;
  manual: { classCode: string; by: string; at: string } | null;
}): string {
  const { result, classes, labels, manual } = input;
  const computed = computedSentence(result, classes, labels);
  if (!manual) return computed;
  const rulesSay = result.classCode ? `Menurut aturan, toko ini Kelas ${result.classCode}.` : '';
  return `Kelas ${manual.classCode}, dipilih manual oleh ${manual.by} (${manual.at}). ${rulesSay}`.trim();
}

function computedSentence(
  result: Classification,
  classes: readonly StoreClass[],
  labels: VariableLabels,
): string {
  if (result.classCode === null)
    return 'Belum ada kelas yang bisa dipakai. Manager perlu membuat kelas.';
  if (result.ruleName === null) {
    return `Kelas ${result.classCode} karena tidak ada aturan yang cocok (kelas bawaan).`;
  }
  const group = result.trace.find((g) => g.classCode === result.classCode);
  const index = group ? group.rules.findIndex((r) => r.matched) : -1;
  const storeClass = classes.find((c) => c.code === result.classCode);
  const rule = storeClass?.rules.filter((r) => r.isActive)[index];
  const position =
    index >= 0 ? `aturan ${index + 1} (${result.ruleName})` : `aturan ${result.ruleName}`;
  const detail = rule ? `: ${describeRule(rule, labels)}` : '';
  return `Kelas ${result.classCode} karena ${position}${detail}.`;
}

/** The values a store has, for the tooltip and the table, as a safe record. */
export function plainValues(values: VariableValues): Record<string, VariableValue> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, plainValue(value)]));
}
