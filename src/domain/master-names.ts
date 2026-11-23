/**
 * The naming layer of the master data (R1, D149). Every store and product has two names:
 *
 * - `name`: our own (Regenesis) name. It is what every Regenesis user reads and types.
 * - `guardianName`: the name Guardian uses. It is the key for everything that is matched with
 *   Guardian (the report import, reconciliation and verification).
 *
 * Until our name is known, `name` equals `guardianName`. This module is pure: it normalises names,
 * decides which items still lack a Regenesis name, and plans a bulk rename from a CSV file.
 */
import { detectDelimiter, parseCsv, toCsvText } from './csv';

/** Case, accents and blanks do not make two names different. */
export function nameKey(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s ​]+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True when our name was never set: it is still the Guardian name. */
export function lacksRegenesisName(item: { name: string; guardianName: string }): boolean {
  return nameKey(item.name) === nameKey(item.guardianName);
}

/** A byte order mark, so Excel opens the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

export type NameKind = 'OUTLET' | 'PRODUCT';

/** One row of `master_nama_toko.csv` or `master_nama_produk.csv`. */
export type NameFileRow = {
  line: number;
  guardianName: string;
  regenesisName: string;
};

export type NameFileRead = {
  rows: NameFileRow[];
  /** Problems with the file itself (missing column, empty file). */
  fileIssues: string[];
};

const GUARDIAN_HEADERS = ['guardian_name', 'nama_guardian'];
const REGENESIS_HEADERS = ['regenesis_name', 'nama_regenesis', 'nama'];

/** Reads a names file. A leading byte order mark and either delimiter are accepted. */
export function readNameFile(text: string): NameFileRead {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let table: string[][];
  try {
    table = parseCsv(clean, detectDelimiter(clean));
  } catch {
    return { rows: [], fileIssues: ['The file is not valid CSV.'] };
  }
  const header = table[0];
  if (!header) return { rows: [], fileIssues: ['The file is empty.'] };
  const keys = header.map((h) => h.trim().toLowerCase());
  const guardianAt = keys.findIndex((k) => GUARDIAN_HEADERS.includes(k));
  const regenesisAt = keys.findIndex((k) => REGENESIS_HEADERS.includes(k));
  const issues: string[] = [];
  if (guardianAt < 0) issues.push('The column guardian_name is missing.');
  if (regenesisAt < 0) issues.push('The column regenesis_name is missing.');
  if (issues.length > 0) return { rows: [], fileIssues: issues };
  const rows: NameFileRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i] as string[];
    const guardianName = (cells[guardianAt] ?? '').trim();
    if (guardianName === '' && cells.every((c) => c.trim() === '')) continue;
    rows.push({
      line: i + 1,
      guardianName,
      regenesisName: (cells[regenesisAt] ?? '').trim(),
    });
  }
  return { rows, fileIssues: [] };
}

export type NameEntity = { id: string; name: string; guardianName: string };

export type NamePlan = {
  /** Rows that change a name. */
  sets: Array<{
    id: string;
    guardianName: string;
    from: string;
    to: string;
    line: number;
  }>;
  /** Rows whose Regenesis name already is what the file says. */
  unchanged: number;
  /** Rows left blank in the file: nothing to do, the item keeps its current name. */
  blank: number;
  /** Guardian names in the file that match no item in the database. */
  unknownGuardian: Array<{ line: number; guardianName: string }>;
  /** The same Guardian name twice in the file, or two items sharing one Regenesis name. */
  duplicates: Array<{ line: number; message: string }>;
  /** Items in the database that still have no Regenesis name after the plan is applied. */
  stillMissing: NameEntity[];
  /** True when the plan can be applied: no duplicate and no collision. */
  ok: boolean;
};

/**
 * Plans a bulk rename. Rows are matched by Guardian name (case, accents and blanks ignored). The
 * plan refuses to apply anything when the file has a duplicate Guardian name or when two items
 * would end up with the same Regenesis name (including a name another item already carries).
 */
export function planNames(rows: readonly NameFileRow[], entities: readonly NameEntity[]): NamePlan {
  const byGuardian = new Map(entities.map((e) => [nameKey(e.guardianName), e]));
  const seenGuardian = new Map<string, number>();
  const unknownGuardian: NamePlan['unknownGuardian'] = [];
  const duplicates: NamePlan['duplicates'] = [];
  const sets: NamePlan['sets'] = [];
  let unchanged = 0;
  let blank = 0;

  for (const row of rows) {
    if (row.guardianName === '') {
      duplicates.push({ line: row.line, message: 'The Guardian name is empty.' });
      continue;
    }
    const key = nameKey(row.guardianName);
    const firstLine = seenGuardian.get(key);
    if (firstLine !== undefined) {
      duplicates.push({
        line: row.line,
        message: `The Guardian name "${row.guardianName}" already appears on line ${firstLine}.`,
      });
      continue;
    }
    seenGuardian.set(key, row.line);
    const entity = byGuardian.get(key);
    if (!entity) {
      unknownGuardian.push({ line: row.line, guardianName: row.guardianName });
      continue;
    }
    if (row.regenesisName === '') {
      blank++;
      continue;
    }
    if (entity.name === row.regenesisName) {
      unchanged++;
      continue;
    }
    sets.push({
      id: entity.id,
      guardianName: entity.guardianName,
      from: entity.name,
      to: row.regenesisName,
      line: row.line,
    });
  }

  // Names after the plan: a collision between two items is refused as a whole.
  const finalName = new Map(entities.map((e) => [e.id, e.name]));
  for (const set of sets) finalName.set(set.id, set.to);
  const owners = new Map<string, string[]>();
  for (const [id, name] of finalName) {
    const key = nameKey(name);
    owners.set(key, [...(owners.get(key) ?? []), id]);
  }
  for (const set of sets) {
    const sharing = owners.get(nameKey(set.to)) ?? [];
    if (sharing.length > 1) {
      duplicates.push({
        line: set.line,
        message: `The name "${set.to}" would belong to more than one item.`,
      });
    }
  }

  const stillMissing = entities
    .filter((e) =>
      lacksRegenesisName({ name: finalName.get(e.id) ?? e.name, guardianName: e.guardianName }),
    )
    .sort((a, b) => a.guardianName.localeCompare(b.guardianName));

  return {
    sets,
    unchanged,
    blank,
    unknownGuardian,
    duplicates,
    stillMissing,
    ok: duplicates.length === 0,
  };
}

/**
 * The template the owner fills in: every item of the database with its current names. Items that
 * still lack a Regenesis name have a blank `regenesis_name` and the note "ISI MANUAL".
 */
export function nameTemplateCsv(
  kind: NameKind,
  items: ReadonlyArray<NameEntity & { extra: string }>,
): string {
  const extraHeader = kind === 'OUTLET' ? 'kota' : 'range';
  const rows = items
    .slice()
    .sort((a, b) => a.guardianName.localeCompare(b.guardianName))
    .map((item) => {
      const missing = lacksRegenesisName(item);
      return [
        item.guardianName,
        item.extra,
        missing ? '' : item.name,
        missing ? 'ISI MANUAL' : 'sudah terisi',
      ];
    });
  return `${BOM}${toCsvText(['guardian_name', extraHeader, 'regenesis_name', 'sumber'], rows)}`;
}
