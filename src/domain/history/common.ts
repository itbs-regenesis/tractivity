/**
 * Shared helpers for the history importer (launch of 2026-11-23). Pure functions, no I/O.
 *
 * Time convention: the Google Form exports hold wall clock times in Asia/Jakarta without a zone.
 * The spreadsheet reader hands them over as `Date` objects whose UTC components ARE the Jakarta
 * wall clock (this is how ExcelJS decodes a plain date time cell). `wallDate` and `wallToInstant`
 * are the only places that know this, so the rest of the module never mixes the two meanings.
 */

import { parseCsv } from '../csv';
import { addDays, JAKARTA_OFFSET_MS, parseBusinessDate } from '../dates';

export type HistoryCell = string | number | Date | null | undefined;
export type HistoryGrid = HistoryCell[][];

/** 'YYYY-MM-DD' of a wall clock Date (UTC components). */
export function wallDate(wall: Date): string {
  const y = String(wall.getUTCFullYear()).padStart(4, '0');
  const m = String(wall.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wall.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The real instant of a Jakarta wall clock reading. */
export function wallToInstant(wall: Date): Date {
  return new Date(wall.getTime() - JAKARTA_OFFSET_MS);
}

/** The instant of `HH:MM` on a business date in Jakarta. */
export function instantAt(businessDate: string, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = businessDate.split('-').map(Number);
  return new Date(Date.UTC(y as number, (mo as number) - 1, d as number, h, m) - JAKARTA_OFFSET_MS);
}

/** Lower case, accents out, runs of blanks collapsed. Used to compare names typed in forms. */
export function normalizeName(text: unknown): string {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export type NumberCell =
  | { kind: 'blank' }
  | { kind: 'number'; value: number }
  | { kind: 'ambiguous'; text: string }
  | { kind: 'text'; text: string };

/**
 * A count typed into a form. A blank is a blank, a whole number is a number, a cell that holds
 * several numbers ("3, 10") is ambiguous and must not be guessed, anything else is plain text.
 */
export function readNumber(cell: HistoryCell): NumberCell {
  if (cell === null || cell === undefined) return { kind: 'blank' };
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? { kind: 'number', value: cell } : { kind: 'blank' };
  }
  if (cell instanceof Date) return { kind: 'text', text: wallDate(cell) };
  const text = String(cell).trim();
  if (text === '') return { kind: 'blank' };
  if (/^\d+(?:[.,]0+)?$/.test(text)) return { kind: 'number', value: Number.parseInt(text, 10) };
  if ((text.match(/\d+/g) ?? []).length >= 2 && /^[\d\s,;./+-]+$/.test(text)) {
    return { kind: 'ambiguous', text };
  }
  return { kind: 'text', text };
}

export function readText(cell: HistoryCell): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return wallDate(cell);
  return String(cell).trim();
}

/** Column index by header text. Matching ignores case and blanks. Throws when a header is absent. */
export function columnIndex(header: HistoryCell[], match: string | RegExp): number {
  const wanted = typeof match === 'string' ? normalizeName(match) : null;
  const index = header.findIndex((cell) => {
    const text = normalizeName(cell);
    return wanted !== null ? text === wanted : (match as RegExp).test(text);
  });
  if (index < 0) throw new Error(`History file: no column matches ${String(match)}`);
  return index;
}

/** All columns whose header matches, in sheet order. */
export function columnsMatching(header: HistoryCell[], match: RegExp): number[] {
  const found: number[] = [];
  header.forEach((cell, index) => {
    if (match.test(normalizeName(cell))) found.push(index);
  });
  return found;
}

/** The text inside the last square brackets of a header, for example the product of a matrix row. */
export function bracketLabel(header: HistoryCell): string {
  const match = /\[([^\]]+)\]\s*$/.exec(String(header ?? ''));
  return match ? (match[1] as string).trim() : '';
}

/** A window of valid business dates around a submission date (inclusive). */
export function dateWindow(submitted: string, daysBefore: number, daysAfter: number) {
  const low = addDays(parseBusinessDate(submitted), -daysBefore);
  const high = addDays(parseBusinessDate(submitted), daysAfter);
  return { low: low as string, high: high as string };
}

export function inWindow(date: string, window: { low: string; high: string }): boolean {
  return date >= window.low && date <= window.high;
}

/** 'YYYY-MM-DD' with the day and the month swapped, or null when the swap is not a real date. */
export function swapDayMonth(date: string): string | null {
  const [y, m, d] = date.split('-');
  if (!y || !m || !d) return null;
  if (Number(d) > 12) return null;
  const swapped = `${y}-${d}-${m}`;
  try {
    parseBusinessDate(swapped);
    return swapped;
  } catch {
    return null;
  }
}

export type MapDecision = { target: string } | { skip: true; reason: string };
export type NameMap = Map<string, MapDecision>;

/**
 * Reads one of the hand checked mapping files. Columns: the name as typed in the form, the
 * proposed master name, the confidence (HIGH or CONFIRM) and the owner decision.
 * The decision TERIMA accepts the proposal, LEWATI skips the item, any other text replaces the
 * proposal. An empty decision accepts only a HIGH row, a CONFIRM row without a decision is
 * skipped and reported. The proposal column is found by its header (it starts with "usulan").
 */
export function readNameMap(csv: string): NameMap {
  const rows = parseCsv(csv);
  const header = (rows[0] ?? []).map((cell) => normalizeName(cell));
  const formAt = header.indexOf('nama_di_form');
  const proposalAt = header.findIndex((cell) => cell.startsWith('usulan'));
  const confidenceAt = header.indexOf('keyakinan');
  const decisionAt = header.indexOf('keputusan_anda');
  if (formAt < 0 || proposalAt < 0 || confidenceAt < 0 || decisionAt < 0) {
    throw new Error(
      'Mapping file: expected columns nama_di_form, usulan_*, keyakinan, keputusan_anda',
    );
  }
  const map: NameMap = new Map();
  for (const row of rows.slice(1)) {
    const formName = normalizeName(row[formAt]);
    if (formName === '') continue;
    const proposal = String(row[proposalAt] ?? '').trim();
    const confidence = String(row[confidenceAt] ?? '')
      .trim()
      .toUpperCase();
    const decision = String(row[decisionAt] ?? '').trim();
    const verdict = decision.toUpperCase();
    if (verdict === 'LEWATI') {
      map.set(formName, { skip: true, reason: 'Dilewati atas keputusan pemilik' });
    } else if (verdict === 'TERIMA') {
      map.set(
        formName,
        proposal === '' || proposal.startsWith('(')
          ? { skip: true, reason: 'Tidak ada padanan di master' }
          : { target: proposal },
      );
    } else if (decision !== '') {
      map.set(formName, { target: decision });
    } else if (confidence === 'HIGH' && proposal !== '' && !proposal.startsWith('(')) {
      map.set(formName, { target: proposal });
    } else {
      map.set(formName, { skip: true, reason: 'Pemetaan belum diputuskan pemilik' });
    }
  }
  return map;
}

/**
 * Looks a form name up in a map. Product headers in the form carry a size the mapping file may
 * omit ("... cleansing gel 200ml" against "... cleansing gel"), so a prefix match is accepted
 * when exactly one entry matches.
 */
export function lookupName(map: NameMap, formName: string): MapDecision | null {
  const key = normalizeName(formName);
  const exact = map.get(key);
  if (exact) return exact;
  const prefixes = [...map.entries()].filter(
    ([name]) => key.startsWith(name) || name.startsWith(key),
  );
  return prefixes.length === 1 ? (prefixes[0] as [string, MapDecision])[1] : null;
}
