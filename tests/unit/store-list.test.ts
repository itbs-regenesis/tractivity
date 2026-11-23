import { describe, expect, it } from 'vitest';
import { parseBaCsv, parseOutletCsv, parseRegionCsv } from '../../src/domain/imports';
import {
  planStoreList,
  readStoreListGrid,
  titleCase,
  usernameFor,
} from '../../src/domain/store-list';

const grid = [
  ['', '', ''],
  ['LIST TOKO', '', ''],
  ['Row Labels', 'AREA', 'NAMA BA'],
  ['GUARD AEON MALL SENTUL CITY', 'BOGOR', 'NINO'],
  ['GUARD PLAZA INDONESIA 2', 'JAKARTA PUSAT', ''],
  ['GUARD GRAND INDONESIA 2', 'JAKARTA PUSAT', 'DESI'],
  ['GUARD ECOMM SHOPEE', 'ONLINE', ''],
  ['GUARD  MALL, CENTRAL PARK', 'JAKARTA BARAT', 'Syafika  Yahya'],
  ['(blank)', '', ''],
  ['Grand Total', '', ''],
  ['AFTER THE TOTAL', 'BALI', ''],
];

describe('store coverage list', () => {
  it('reads the rows between the title row and the grand total', () => {
    const rows = readStoreListGrid(grid);
    expect(rows.map((r) => r.store)).toEqual([
      'GUARD AEON MALL SENTUL CITY',
      'GUARD PLAZA INDONESIA 2',
      'GUARD GRAND INDONESIA 2',
      'GUARD ECOMM SHOPEE',
      'GUARD MALL, CENTRAL PARK',
    ]);
    expect(rows[4]?.ba).toBe('Syafika Yahya');
  });

  it('leaves online channels out and plans regions, outlets and BAs', () => {
    const plan = planStoreList(readStoreListGrid(grid));
    expect(plan.skipped).toEqual([{ store: 'GUARD ECOMM SHOPEE', reason: 'online_area' }]);
    expect(plan.regions).toEqual(['BOGOR', 'JAKARTA BARAT', 'JAKARTA PUSAT']);
    expect(plan.outlets).toBe(4);
    expect(plan.bas.map((b) => [b.username, b.fullName, b.region])).toEqual([
      ['nino', 'Nino', 'BOGOR'],
      ['desi', 'Desi', 'JAKARTA PUSAT'],
      ['syafika.yahya', 'Syafika Yahya', 'JAKARTA BARAT'],
    ]);
  });

  it('produces CSV the existing importers accept without a single issue', () => {
    const plan = planStoreList(readStoreListGrid(grid));
    expect(parseRegionCsv(plan.regionsCsv).issues).toEqual([]);
    const outlets = parseOutletCsv(plan.outletsCsv);
    expect(outlets.issues).toEqual([]);
    expect(outlets.rows).toHaveLength(4);
    expect(outlets.rows.find((o) => o.guardianName.includes('CENTRAL PARK'))?.guardianName).toBe(
      'GUARD MALL, CENTRAL PARK',
    ); // a comma inside a name survives the quoting
    expect(outlets.rows[0]?.city).toBe('Bogor');
    expect(parseBaCsv(plan.basCsv).issues).toEqual([]);
  });

  it('keeps one region for a BA listed in two areas and says so', () => {
    const plan = planStoreList([
      { store: 'A', area: 'BALI', ba: 'ANI' },
      { store: 'B', area: 'JATIM', ba: 'Ani' },
    ]);
    expect(plan.bas).toHaveLength(1);
    expect(plan.bas[0]?.region).toBe('BALI');
    expect(plan.warnings).toHaveLength(1);
  });

  it('makes usernames and names the importers accept', () => {
    expect(usernameFor('BOBI SAKADEWO')).toBe('bobi.sakadewo');
    expect(usernameFor('  Siti  Nur-Aini ')).toBe('siti.nur.aini');
    expect(usernameFor('José')).toBe('jose');
    expect(titleCase('JAKARTA SELATAN')).toBe('Jakarta Selatan');
  });

  it('returns nothing when the sheet has no title row', () => {
    expect(readStoreListGrid([['a', 'b']])).toEqual([]);
  });
});
