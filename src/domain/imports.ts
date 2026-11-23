/**
 * CSV imports for master data: products, regions, outlets and DA accounts. Pure parsing with every
 * problem reported by line, field and code, so the Manager can fix the file in one pass.
 */
import { detectDelimiter, parseCsv } from './csv';
import { isValidEan13 } from './ean13';
import { PRODUCT_CHANNELS, type ProductChannel } from './enums';
import { isValidUsername } from './username';

export type ImportIssue = { line: number; field: string; code: string };

export const MAX_IMPORT_ROWS = 2000;

type Getter = (field: string) => string;

function readTable<T>(
  text: string,
  required: readonly string[],
  buildRow: (get: Getter, line: number, report: (field: string, code: string) => void) => T | null,
): { rows: Array<T & { line: number }>; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  let table: string[][];
  try {
    table = parseCsv(text, detectDelimiter(text));
  } catch {
    return { rows: [], issues: [{ line: 1, field: '', code: 'csv_malformed' }] };
  }
  const header = table[0];
  if (!header) return { rows: [], issues: [{ line: 1, field: '', code: 'empty_file' }] };

  const columns = new Map<string, number>();
  header.forEach((name, index) => {
    const key = name.trim().toLowerCase();
    if (key && !columns.has(key)) columns.set(key, index);
  });
  for (const name of required) {
    if (!columns.has(name)) issues.push({ line: 1, field: name, code: 'missing_column' });
  }
  if (issues.length > 0) return { rows: [], issues };
  if (table.length - 1 > MAX_IMPORT_ROWS) {
    return { rows: [], issues: [{ line: 1, field: '', code: 'too_many_rows' }] };
  }

  const rows: Array<T & { line: number }> = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i] as string[];
    const line = i + 1;
    const get: Getter = (field) => {
      const index = columns.get(field);
      return index === undefined ? '' : (cells[index] ?? '').trim();
    };
    const before = issues.length;
    const built = buildRow(get, line, (field, code) => issues.push({ line, field, code }));
    if (built !== null && issues.length === before) rows.push({ ...built, line });
  }
  return { rows, issues };
}

function flagUniques<T extends { line: number }>(
  rows: T[],
  issues: ImportIssue[],
  field: string,
  keyOf: (row: T) => string | null,
  code: string,
): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = keyOf(row);
    if (key === null) return true;
    if (seen.has(key)) {
      issues.push({ line: row.line, field, code });
      return false;
    }
    seen.add(key);
    return true;
  });
}

function parseBool(text: string, fallback: boolean): boolean | null {
  if (text === '') return fallback;
  const v = text.toLowerCase();
  if (['ya', 'yes', 'true', '1', 'aktif'].includes(v)) return true;
  if (['tidak', 'no', 'false', '0', 'nonaktif'].includes(v)) return false;
  return null;
}

// ---- products -------------------------------------------------------------------------------

export type ProductRow = {
  range: string;
  /** The name Guardian uses (the key of the import). */
  guardianName: string;
  /** OUR name, or null when the file has none: a new product then takes the Guardian name. */
  name: string | null;
  channel: ProductChannel;
  rrpIdr: number | null;
  barcodeEan: string | null;
  /** Null when the cell is blank: a new product gets the default, an existing one is left alone. */
  serialUnique: boolean | null;
  isActive: boolean | null;
  sortOrder: number | null;
};

/**
 * Columns: range, channel (required) and a name: `nama_guardian` (the name Guardian uses, the key of
 * the import) and optionally `nama` (our own name). The old header `name` is still accepted and means
 * the Guardian name, so an older file never renames anything by accident (D149).
 * Optional: rrp_idr, barcode_ean, serial_unique, is_active, sort_order.
 */
export function parseProductCsv(text: string) {
  const parsed = readTable<ProductRow>(text, ['range', 'channel'], (get, _line, report) => {
    const range = get('range').toUpperCase();
    const guardianName = get('nama_guardian') || get('name');
    const ownName = get('nama');
    const channelText = get('channel')
      .toUpperCase()
      .replace(/\s*&\s*/g, ' & ');
    const channel = PRODUCT_CHANNELS.find((c) => c === channelText);
    if (!range) report('range', 'required');
    if (!guardianName) report('nama_guardian', 'required');
    if (!channel) report('channel', 'bad_channel');

    let rrpIdr: number | null = null;
    const rrp = get('rrp_idr');
    if (rrp !== '') {
      if (/^\d+$/.test(rrp)) rrpIdr = Number(rrp);
      else report('rrp_idr', 'bad_number');
    }
    const ean = get('barcode_ean');
    if (ean !== '' && !isValidEan13(ean)) report('barcode_ean', 'bad_ean13');
    const rawSerial = get('serial_unique');
    const serialUnique = rawSerial === '' ? null : parseBool(rawSerial, false);
    if (rawSerial !== '' && serialUnique === null) report('serial_unique', 'bad_boolean');
    const rawActive = get('is_active');
    const isActive = rawActive === '' ? null : parseBool(rawActive, true);
    if (rawActive !== '' && isActive === null) report('is_active', 'bad_boolean');
    const order = get('sort_order');
    if (order !== '' && !/^\d+$/.test(order)) report('sort_order', 'bad_number');

    if (
      !range ||
      !guardianName ||
      !channel ||
      (rawSerial !== '' && serialUnique === null) ||
      (rawActive !== '' && isActive === null)
    )
      return null;
    return {
      range,
      guardianName,
      name: ownName === '' ? null : ownName,
      channel,
      rrpIdr,
      barcodeEan: ean === '' ? null : ean,
      serialUnique,
      isActive,
      sortOrder: order === '' ? null : Number(order),
    };
  });
  const rows = flagUniques(
    parsed.rows,
    parsed.issues,
    'nama_guardian',
    (r) => r.guardianName.toLowerCase(),
    'duplicate_name',
  );
  return {
    rows: flagUniques(rows, parsed.issues, 'barcode_ean', (r) => r.barcodeEan, 'duplicate_barcode'),
    issues: parsed.issues,
  };
}

// ---- regions, outlets, DA --------------------------------------------------------------------

export type RegionRow = { name: string };

export function parseRegionCsv(text: string) {
  const parsed = readTable<RegionRow>(text, ['name'], (get, _line, report) => {
    const name = get('name');
    if (!name) {
      report('name', 'required');
      return null;
    }
    return { name };
  });
  return {
    rows: flagUniques(
      parsed.rows,
      parsed.issues,
      'name',
      (r) => r.name.toLowerCase(),
      'duplicate_name',
    ),
    issues: parsed.issues,
  };
}

export type OutletImportRow = {
  region: string;
  /** The name Guardian uses (the key of the import). */
  guardianName: string;
  /** OUR name, or null when the file has none: a new outlet then takes the Guardian name. */
  name: string | null;
  city: string;
  opensAt: string | null;
  closesAt: string | null;
  isActive: boolean;
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Columns: region, city (required) and a name: `nama_guardian` (the key of the import) and optionally
 * `nama` (our own name). The old header `name` still works and means the Guardian name (D149).
 * Optional: opens_at, closes_at as HH:MM; is_active.
 */
export function parseOutletCsv(text: string) {
  const parsed = readTable<OutletImportRow>(text, ['region', 'city'], (get, _line, report) => {
    const region = get('region');
    const guardianName = get('nama_guardian') || get('name');
    const ownName = get('nama');
    const city = get('city');
    if (!region) report('region', 'required');
    if (!guardianName) report('nama_guardian', 'required');
    if (!city) report('city', 'required');
    const opens = get('opens_at');
    const closes = get('closes_at');
    if (opens !== '' && !CLOCK.test(opens)) report('opens_at', 'bad_clock');
    if (closes !== '' && !CLOCK.test(closes)) report('closes_at', 'bad_clock');
    const isActive = parseBool(get('is_active'), true);
    if (isActive === null) report('is_active', 'bad_boolean');
    if (!region || !guardianName || !city || isActive === null) return null;
    return {
      region,
      guardianName,
      name: ownName === '' ? null : ownName,
      city,
      opensAt: opens === '' ? null : opens,
      closesAt: closes === '' ? null : closes,
      isActive,
    };
  });
  return {
    rows: flagUniques(
      parsed.rows,
      parsed.issues,
      'nama_guardian',
      (r) => r.guardianName.toLowerCase(),
      'duplicate_name',
    ),
    issues: parsed.issues,
  };
}

export type BaImportRow = {
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  region: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Columns: username, full_name, region (required); email, phone. All imported accounts are DA. */
export function parseBaCsv(text: string) {
  const parsed = readTable<BaImportRow>(
    text,
    ['username', 'full_name', 'region'],
    (get, _line, report) => {
      const username = get('username').toLowerCase();
      const fullName = get('full_name');
      const region = get('region');
      const email = get('email').toLowerCase();
      if (!isValidUsername(username)) report('username', 'bad_username');
      if (!fullName) report('full_name', 'required');
      if (!region) report('region', 'required');
      if (email !== '' && !EMAIL.test(email)) report('email', 'bad_email');
      if (!isValidUsername(username) || !fullName || !region) return null;
      return {
        username,
        fullName,
        email: email === '' ? null : email,
        phone: get('phone') || null,
        region,
      };
    },
  );
  const rows = flagUniques(
    parsed.rows,
    parsed.issues,
    'username',
    (r) => r.username,
    'duplicate_username',
  );
  return {
    rows: flagUniques(rows, parsed.issues, 'email', (r) => r.email, 'duplicate_email'),
    issues: parsed.issues,
  };
}
