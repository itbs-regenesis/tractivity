/**
 * Reading a block copied from a spreadsheet into values of the hand typed store variables.
 * Pure: no framework, no I/O. The screen shows the result as a preview before anything is saved.
 *
 * Layout of the block: one store per line, the store name first, then one cell per variable
 * separated by a tab. A first line whose cells are the labels of variables is a header and picks
 * the columns; without a header the cells follow the order of the variables on the screen.
 * An empty cell is skipped (it never clears a value); a single "-" clears the value.
 */

export type PasteVariable = {
  key: string;
  label: string;
  kind: 'NUMBER' | 'TEXT' | 'BOOLEAN' | 'CHOICE';
  choices: string[];
};

export type PasteStore = { outletId: string; outletName: string };

export type PasteValue = number | string | boolean | null;

export type PasteEntry = {
  outletId: string;
  outletName: string;
  key: string;
  label: string;
  value: PasteValue;
};

export type PasteProblem = {
  /** The line of the pasted text, from 1. */
  line: number;
  text: string;
};

export type PasteResult = {
  entries: PasteEntry[];
  problems: PasteProblem[];
  /** The variables the columns were matched to, in column order. */
  columns: string[];
  /** True when the first line was read as a header. */
  hadHeader: boolean;
};

const clean = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

/** "1.250" is 1250, "12,5" is 12.5, "1.250,5" is 1250.5; anything else that is not a plain number is rejected. */
export function parseNumberId(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, '');
  if (text === '') return null;
  let normalised = text;
  if (text.includes(',')) {
    normalised = text.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) {
    normalised = text.replace(/\./g, '');
  }
  if (!/^-?\d+(\.\d+)?$/.test(normalised)) return null;
  const value = Number(normalised);
  return Number.isFinite(value) ? value : null;
}

function parseCell(
  raw: string,
  variable: PasteVariable,
): { ok: true; value: PasteValue } | { ok: false } {
  const text = raw.trim();
  if (text === '-') return { ok: true, value: null };
  if (variable.kind === 'NUMBER') {
    const n = parseNumberId(text);
    return n === null ? { ok: false } : { ok: true, value: n };
  }
  if (variable.kind === 'BOOLEAN') {
    const t = clean(text);
    if (['ya', 'true', 'y', '1', 'iya'].includes(t)) return { ok: true, value: true };
    if (['tidak', 'false', 'n', '0', 'tdk'].includes(t)) return { ok: true, value: false };
    return { ok: false };
  }
  if (variable.kind === 'CHOICE') {
    const hit = variable.choices.find((c) => clean(c) === clean(text));
    return hit === undefined ? { ok: false } : { ok: true, value: hit };
  }
  return text.length > 200 ? { ok: false } : { ok: true, value: text };
}

export function parsePaste(
  text: string,
  variables: readonly PasteVariable[],
  stores: readonly PasteStore[],
): PasteResult {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line, index) => ({ line: index + 1, cells: line.split('\t') }))
    .filter((l) => l.cells.some((c) => c.trim() !== ''));

  const problems: PasteProblem[] = [];
  const byName = new Map<string, PasteStore[]>();
  for (const s of stores) {
    const list = byName.get(clean(s.outletName)) ?? [];
    list.push(s);
    byName.set(clean(s.outletName), list);
  }

  // header: every cell after the first is the label or key of a variable
  let columns = variables.slice();
  let hadHeader = false;
  const first = lines[0];
  if (first) {
    const labels = first.cells.slice(1).map((c) => clean(c));
    const matched = labels.map((l) => variables.find((v) => clean(v.label) === l || v.key === l));
    if (labels.length > 0 && matched.every((m) => m !== undefined)) {
      columns = matched as PasteVariable[];
      hadHeader = true;
      lines.shift();
    }
  }

  const entries: PasteEntry[] = [];
  for (const { line, cells } of lines) {
    const name = (cells[0] ?? '').trim();
    const hits = byName.get(clean(name)) ?? [];
    if (hits.length === 0) {
      problems.push({ line, text: `Toko "${name}" tidak ditemukan.` });
      continue;
    }
    if (hits.length > 1 || !hits[0]) {
      problems.push({ line, text: `Nama toko "${name}" dipakai lebih dari satu toko.` });
      continue;
    }
    const store = hits[0];
    if (cells.length - 1 > columns.length) {
      problems.push({
        line,
        text: `Baris "${name}" punya lebih banyak kolom daripada variabel yang tersedia.`,
      });
      continue;
    }
    columns.forEach((variable, i) => {
      const raw = cells[i + 1];
      if (raw === undefined || raw.trim() === '') return;
      const parsed = parseCell(raw, variable);
      if (!parsed.ok) {
        problems.push({
          line,
          text: `Nilai "${raw.trim()}" untuk ${variable.label} di toko "${name}" tidak bisa dibaca.`,
        });
        return;
      }
      entries.push({
        outletId: store.outletId,
        outletName: store.outletName,
        key: variable.key,
        label: variable.label,
        value: parsed.value,
      });
    });
  }
  return { entries, problems, columns: columns.map((c) => c.key), hadHeader };
}
