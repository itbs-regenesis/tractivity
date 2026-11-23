/**
 * Turns the Uriage store coverage sheet ("COVERAGE BA", the owner's file keeps that name: store name, area, DA name) into the three
 * CSV texts the master data importers already take: regions, outlets and DA accounts. Pure text
 * work, so it can be tested without a spreadsheet. Rows in the area ONLINE (e-commerce channels,
 * head office, spare site numbers) are not counters a DA can stand at, so they are left out and
 * reported.
 */
import { toCsvText } from './csv';

export type StoreListRow = { store: string; area: string; ba: string };

export type StoreListPlan = {
  regionsCsv: string;
  outletsCsv: string;
  basCsv: string;
  regions: string[];
  outlets: number;
  bas: Array<{ username: string; fullName: string; region: string; store: string }>;
  skipped: Array<{ store: string; reason: 'online_area' | 'no_area' }>;
  warnings: Array<{ ba: string; message: string }>;
};

const clean = (text: string): string => text.replace(/[\s\u00a0\u200b]+/g, ' ').trim();

export function titleCase(text: string): string {
  return clean(text)
    .toLowerCase()
    .split(' ')
    .map((word) => (word === '' ? word : word[0]?.toUpperCase() + word.slice(1)))
    .join(' ');
}

/** "SYAFIKA YAHYA" becomes "syafika.yahya": a-z, 0-9, dot, underscore, strip; 3 to 32 characters. */
export function usernameFor(fullName: string): string {
  return clean(fullName)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32);
}

/**
 * Finds the data rows of the coverage sheet in a grid of cell texts: after the row that has the
 * column titles AREA and NAMA BA, up to the "Grand Total" row. Columns are found by title.
 */
export function readStoreListGrid(grid: string[][]): StoreListRow[] {
  const headerAt = grid.findIndex((row) =>
    row.some((cell) => clean(cell).toUpperCase() === 'AREA'),
  );
  if (headerAt < 0) return [];
  const header = (grid[headerAt] as string[]).map((cell) => clean(cell).toUpperCase());
  const areaCol = header.indexOf('AREA');
  const baCol = header.indexOf('NAMA BA');
  const storeCol = 0;
  const rows: StoreListRow[] = [];
  for (const row of grid.slice(headerAt + 1)) {
    const store = clean(row[storeCol] ?? '');
    if (/^grand total$/i.test(store)) break;
    if (store === '' || /^\(blank\)$/i.test(store)) continue;
    rows.push({
      store,
      area: clean(row[areaCol] ?? ''),
      ba: baCol >= 0 ? clean(row[baCol] ?? '') : '',
    });
  }
  return rows;
}

export function planStoreList(rows: readonly StoreListRow[]): StoreListPlan {
  const skipped: StoreListPlan['skipped'] = [];
  const kept: StoreListRow[] = [];
  for (const row of rows) {
    if (row.area === '') skipped.push({ store: row.store, reason: 'no_area' });
    else if (row.area.toUpperCase() === 'ONLINE')
      skipped.push({ store: row.store, reason: 'online_area' });
    else kept.push(row);
  }

  const regions = [...new Set(kept.map((r) => r.area.toUpperCase()))].sort();
  const warnings: StoreListPlan['warnings'] = [];
  const bas = new Map<string, StoreListPlan['bas'][number]>();
  for (const row of kept) {
    if (row.ba === '') continue;
    const username = usernameFor(row.ba);
    const region = row.area.toUpperCase();
    const known = bas.get(username);
    if (known) {
      if (known.region !== region) {
        warnings.push({
          ba: row.ba,
          message: `listed in two areas (${known.region} and ${region}); a DA has one region, ${known.region} is kept`,
        });
      }
      continue;
    }
    bas.set(username, { username, fullName: titleCase(row.ba), region, store: row.store });
  }

  return {
    regionsCsv: toCsvText(
      ['name'],
      regions.map((r) => [r]),
    ),
    outletsCsv: toCsvText(
      ['region', 'nama_guardian', 'city'],
      kept.map((r) => [r.area.toUpperCase(), r.store, titleCase(r.area)]),
    ),
    basCsv: toCsvText(
      ['username', 'full_name', 'region'],
      [...bas.values()].map((b) => [b.username, b.fullName, b.region]),
    ),
    regions,
    outlets: kept.length,
    bas: [...bas.values()],
    skipped,
    warnings,
  };
}
