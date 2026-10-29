import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCellDate, parseQuantity, readRows, suggestMapping } from '@/domain/guardian/grid';
import { matchName } from '@/domain/guardian/match';
import { diceCoefficient, normalizeName, similarity } from '@/domain/guardian/names';
import {
  allocateProportionally,
  type ClaimRow,
  type GuardianRow,
  reconcile,
  verifiedSummary,
} from '@/domain/guardian/reconcile';

describe('normalizeName', () => {
  it('lowercases, drops accents and punctuation, and splits digits from letters', () => {
    expect(normalizeName('Guardian  Grand-Indonesia (Lt. 3)', 'OUTLET')).toBe(
      'grand indonesia lt 3',
    );
    expect(normalizeName('AGE ABSOLU SERUM B 30ML', 'PRODUCT')).toBe('age absolu serum b 30 ml');
    expect(normalizeName('BARIESUN SPF50+ AQUA FLUID', 'PRODUCT')).toBe(
      'bariesun spf 50 aqua fluid',
    );
  });

  it('drops the brand word that is on every name but never an empty result', () => {
    expect(normalizeName('URIAGE Thermal Water', 'PRODUCT')).toBe('thermal water');
    expect(normalizeName('Guardian', 'OUTLET')).toBe('guardian');
    expect(normalizeName('GDN Plaza Senayan', 'OUTLET')).toBe('plaza senayan');
  });
});

describe('similarity', () => {
  it('is 1 for equal names and 0 for empty ones', () => {
    expect(similarity('a b', 'a b')).toBe(1);
    expect(similarity('', 'a')).toBe(0);
    expect(diceCoefficient('night', 'nacht')).toBeGreaterThan(0.2);
  });

  it('is symmetric and stays within 0 and 1 (property)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.string({ maxLength: 30 }), (a, b) => {
        const x = normalizeName(a, 'PRODUCT');
        const y = normalizeName(b, 'PRODUCT');
        const s = similarity(x, y);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
        expect(similarity(y, x)).toBeCloseTo(s, 10);
      }),
    );
  });

  it('keeps different sizes apart: 50 ml is not 150 ml', () => {
    const a = normalizeName('EAU THERMALE SP 50ML', 'PRODUCT');
    const b = normalizeName('EAU THERMALE SP 150ML', 'PRODUCT');
    expect(similarity(a, b)).toBeLessThanOrEqual(0.7);
    expect(similarity(a, normalizeName('Eau Thermale SP 50 ml', 'PRODUCT'))).toBe(1);
  });
});

const PRODUCTS = [
  { id: 'p-serum', name: 'AGE ABSOLU SERUM B' },
  { id: 'p-cream', name: 'AGE ABSOLU CREME ROSE J' },
  { id: 'p-w50', name: 'EAU THERMALE SP 50ML' },
  { id: 'p-w150', name: 'EAU THERMALE SP 150ML' },
  { id: 'p-fluid', name: 'BARIESUN SPF50+ AQUA FLUID' },
];
const OUTLETS = [
  { id: 'o-gi', name: 'Guardian Grand Indonesia' },
  { id: 'o-ps', name: 'Guardian Plaza Senayan' },
  { id: 'o-pim', name: 'Guardian Pondok Indah Mall' },
];

describe('matchName', () => {
  const none = new Map<string, string>();

  it('matches the same name after normalization without asking', () => {
    expect(matchName('GUARDIAN GRAND INDONESIA', 'OUTLET', OUTLETS, none)).toMatchObject({
      status: 'exact',
      id: 'o-gi',
    });
    expect(matchName('Age Absolu Serum B', 'PRODUCT', PRODUCTS, none)).toMatchObject({
      status: 'exact',
      id: 'p-serum',
    });
  });

  it('matches a close name automatically when it is clearly ahead', () => {
    const m = matchName('GDN Grand Indonesia Mall', 'OUTLET', OUTLETS, none);
    expect(['auto', 'confirm']).toContain(m.status);
    expect(m.suggestions[0]?.id ?? m.id).toBe('o-gi');
  });

  it('asks for confirmation when the match is plausible but not certain', () => {
    const m = matchName('URIAGE AGE ABSOLU SERUM 30ML', 'PRODUCT', PRODUCTS, none);
    expect(m.status).toBe('confirm');
    expect(m.id).toBeNull();
    expect(m.suggestions[0]?.id).toBe('p-serum');
    expect(m.suggestions.length).toBeLessThanOrEqual(3);
  });

  it('never auto-matches a different size', () => {
    const m = matchName('EAU THERMALE SP 150ML', 'PRODUCT', PRODUCTS, none);
    expect(m).toMatchObject({ status: 'exact', id: 'p-w150' });
    const other = matchName('EAU THERMALE SP 200ML', 'PRODUCT', PRODUCTS, none);
    expect(other.status).not.toBe('auto');
    expect(other.status).not.toBe('exact');
  });

  it('gives up on a name that resembles nothing', () => {
    expect(matchName('Kopi Susu Gula Aren', 'PRODUCT', PRODUCTS, none)).toMatchObject({
      status: 'none',
      id: null,
    });
    expect(matchName('', 'OUTLET', OUTLETS, none)).toMatchObject({ status: 'none' });
  });

  it('uses a stored alias before anything else', () => {
    const aliases = new Map([[normalizeName('Gdn PS Mall', 'OUTLET'), 'o-ps']]);
    expect(matchName('Gdn PS Mall', 'OUTLET', OUTLETS, aliases)).toMatchObject({
      status: 'exact',
      id: 'o-ps',
    });
  });

  it('ignores an alias that points at something that no longer exists', () => {
    const aliases = new Map([[normalizeName('Gdn Lama', 'OUTLET'), 'o-gone']]);
    expect(matchName('Gdn Lama', 'OUTLET', OUTLETS, aliases).status).not.toBe('exact');
  });
});

describe('suggestMapping', () => {
  it('finds the header row and the columns by their names, in Indonesian or English', () => {
    const grid = [
      ['Laporan penjualan Uriage', '', '', ''],
      ['Periode', 'Oktober 2026', '', ''],
      ['', '', '', ''],
      ['No', 'Nama Outlet', 'Nama Produk', 'Qty Terjual'],
      ['1', 'Guardian GI', 'Serum', '5'],
    ];
    const { mapping, complete } = suggestMapping(grid);
    expect(mapping).toEqual({ headerRow: 3, outlet: 1, product: 2, qty: 3, date: null });
    expect(complete).toBe(true);
    expect(suggestMapping([['Store', 'Item', 'Quantity', 'Date']]).mapping).toEqual({
      headerRow: 0,
      outlet: 0,
      product: 1,
      qty: 2,
      date: 3,
    });
  });

  it('says so when it cannot find all the columns', () => {
    const result = suggestMapping([['foo', 'bar', 'baz']]);
    expect(result.complete).toBe(false);
    expect(result.mapping.outlet).toBe(-1);
  });
});

describe('parseQuantity', () => {
  it('reads whole numbers however a spreadsheet writes them', () => {
    expect(parseQuantity('12')).toEqual({ qty: 12 });
    expect(parseQuantity(' 12 ')).toEqual({ qty: 12 });
    expect(parseQuantity('12.0')).toEqual({ qty: 12 });
    expect(parseQuantity('1.250')).toEqual({ qty: 1250 });
    expect(parseQuantity('1,250')).toEqual({ qty: 1250 });
    expect(parseQuantity('1.234.567')).toEqual({ qty: 1234567 });
  });

  it('reads a return as a negative number, with a minus sign or in brackets', () => {
    expect(parseQuantity('-3')).toEqual({ qty: -3 });
    expect(parseQuantity('(3)')).toEqual({ qty: -3 });
    expect(parseQuantity('(1.250)')).toEqual({ qty: -1250 });
    expect(parseQuantity('-1,250')).toEqual({ qty: -1250 });
  });

  it('reads Indonesian and English notation, with a fraction of zeros', () => {
    expect(parseQuantity('1.234,00')).toEqual({ qty: 1234 });
    expect(parseQuantity('1,234.00')).toEqual({ qty: 1234 });
    expect(parseQuantity('12,00')).toEqual({ qty: 12 });
    expect(parseQuantity('1.234,50')).toEqual({ error: 'invalid' });
    expect(parseQuantity('1,234.5')).toEqual({ error: 'invalid' });
  });

  it('ignores no-break spaces and zero-width characters', () => {
    expect(parseQuantity('1 234')).toEqual({ qty: 1234 });
    expect(parseQuantity('​12​')).toEqual({ qty: 12 });
    expect(parseQuantity('12﻿')).toEqual({ qty: 12 });
    expect(parseQuantity('​')).toEqual({ error: 'empty' });
  });

  it('refuses what is not a whole number', () => {
    expect(parseQuantity('')).toEqual({ error: 'empty' });
    expect(parseQuantity('2,5')).toEqual({ error: 'invalid' });
    expect(parseQuantity('abc')).toEqual({ error: 'invalid' });
    expect(parseQuantity('12 pcs')).toEqual({ error: 'invalid' });
  });
});

describe('parseCellDate', () => {
  it('reads ISO and day-first dates and refuses impossible ones', () => {
    expect(parseCellDate('2026-10-05')).toBe('2026-10-05');
    expect(parseCellDate('2026-10-05T00:00:00.000Z')).toBe('2026-10-05');
    expect(parseCellDate('5/10/2026')).toBe('2026-10-05');
    expect(parseCellDate('05-10-2026')).toBe('2026-10-05');
    expect(parseCellDate('31/02/2026')).toBeNull();
    expect(parseCellDate('besok')).toBeNull();
  });

  it('reads a two digit year, month names and Excel serial numbers', () => {
    expect(parseCellDate('5/10/26')).toBe('2026-10-05');
    expect(parseCellDate('5 Okt 2026')).toBe('2026-10-05');
    expect(parseCellDate('05 October 2026')).toBe('2026-10-05');
    expect(parseCellDate('1 Agu 2026')).toBe('2026-08-01');
    // 46300 days after 1899-12-30 (Excel's day 1 is 1899-12-31)
    expect(parseCellDate('46300')).toBe('2026-10-05');
    expect(parseCellDate('46300.5')).toBe('2026-10-05');
    expect(parseCellDate('12345')).toBeNull(); // a quantity, not a date
    expect(parseCellDate('99999')).toBeNull();
  });
});

describe('readRows', () => {
  const mapping = { headerRow: 0, outlet: 0, product: 1, qty: 2, date: null };
  it('reads data rows, skips blank lines and explains the bad ones', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty'],
      ['GI', 'Serum', '5'],
      ['', '', ''],
      ['GI', '', '3'],
      ['PS', 'Krim', 'x'],
      ['PS', 'Krim', '1.200'],
    ];
    const { rows, issues } = readRows(grid, mapping, '2026-10');
    expect(rows.map((r) => [r.rowNo, r.qty])).toEqual([
      [2, 5],
      [6, 1200],
    ]);
    expect(issues).toEqual([
      { rowNo: 4, reason: 'missing_name' },
      { rowNo: 5, reason: 'bad_quantity' },
    ]);
  });

  it('adds returns to the sales of the same outlet and product and counts them', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty'],
      ['GI', 'Serum', '10'],
      ['GI', 'Serum', '(3)'],
      ['GI', 'Krim', '4'],
      ['PS', 'Serum', '2'],
      ['PS', 'Serum', '-5'],
    ];
    const { rows, issues, summary } = readRows(grid, mapping, '2026-10');
    const byKey = Object.fromEntries(rows.map((r) => [`${r.rawOutlet}|${r.rawProduct}`, r.qty]));
    expect(byKey).toEqual({ 'GI|Serum': 7, 'GI|Krim': 4, 'PS|Serum': 0 });
    expect(summary.returnRows).toBe(2);
    // more returned than sold: nothing can be claimed, and it is said
    expect(issues).toEqual([{ rowNo: 5, reason: 'net_negative' }]);
  });

  it('leaves out total lines and counts them', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty'],
      ['GI', 'Serum', '5'],
      ['TOTAL', '', '5'],
      ['', 'Jumlah', '5'],
      ['Sub Total GI', '', '5'],
      ['GRAND TOTAL', '', '5'],
      ['Summarecon', 'Krim', '2'],
    ];
    const { rows, summary } = readRows(grid, mapping, '2026-10');
    expect(rows.map((r) => r.rawOutlet)).toEqual(['GI', 'Summarecon']);
    expect(summary.subtotalRows).toBe(4);
  });

  it('takes the outlet from the group heading above when asked to', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty'],
      ['GUARDIAN PLAZA SENAYAN', '', ''],
      ['', 'Serum', '5'],
      ['', 'Krim', '3'],
      ['GUARDIAN TENDEAN', '', ''],
      ['', 'Serum', '2'],
    ];
    const asked = readRows(grid, { ...mapping, fillDownOutlet: true }, '2026-10');
    expect(asked.rows.map((r) => [r.rawOutlet, r.rawProduct, r.qty])).toEqual([
      ['GUARDIAN PLAZA SENAYAN', 'Serum', 5],
      ['GUARDIAN PLAZA SENAYAN', 'Krim', 3],
      ['GUARDIAN TENDEAN', 'Serum', 2],
    ]);
    expect(asked.summary.filledDown).toBe(3);
    expect(asked.issues).toEqual([]);
    // not asked: the lines with no outlet are reported, not guessed
    const notAsked = readRows(grid, mapping, '2026-10');
    expect(notAsked.rows).toEqual([]);
    expect(notAsked.issues.length).toBeGreaterThan(0);
  });

  it('cleans no-break spaces and zero-width characters out of names', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty'],
      ['GUARDIAN PLAZA​ SENAYAN', 'SERUM﻿ B', '1 000'],
    ];
    const { rows } = readRows(grid, mapping, '2026-10');
    expect(rows[0]?.rawOutlet).toBe('GUARDIAN PLAZA SENAYAN');
    expect(rows[0]?.rawProduct).toBe('SERUM B');
    expect(rows[0]?.qty).toBe(1000);
  });

  it('skips rows dated outside the chosen month when a date column is mapped', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty', 'Tanggal'],
      ['GI', 'Serum', '5', '2026-10-05'],
      ['GI', 'Serum', '7', '2026-09-30'],
      ['GI', 'Serum', '2', ''],
    ];
    const { rows, summary } = readRows(grid, { ...mapping, date: 3 }, '2026-10');
    expect(rows.map((r) => r.qty)).toEqual([5, 2]);
    expect(summary.outsideMonthRows).toBe(1);
    expect(summary.months).toEqual(['2026-09', '2026-10']);
  });

  it('reads dates written as Excel serials and day-first text, and warns of a second month', () => {
    const grid = [
      ['Outlet', 'Produk', 'Qty', 'Tanggal'],
      ['GI', 'Serum', '1', '46295'], // 2026-09-30
      ['GI', 'Serum', '2', '46296'], // 2026-10-01
      ['GI', 'Serum', '3', '15/10/2026'],
      ['GI', 'Serum', '4', '2 Nov 2026'],
    ];
    const { rows, summary } = readRows(grid, { ...mapping, date: 3 }, '2026-10');
    expect(rows.map((r) => r.qty)).toEqual([2, 3]);
    expect(summary.outsideMonthRows).toBe(2);
    expect(summary.months).toEqual(['2026-09', '2026-10', '2026-11']);
  });
});

describe('allocateProportionally', () => {
  it('splits by the largest remainder and never gives more than a claim', () => {
    expect(allocateProportionally(10, [6, 6])).toEqual([5, 5]);
    expect(allocateProportionally(5, [1, 1, 1])).toEqual([1, 1, 1]);
    expect(allocateProportionally(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(allocateProportionally(100, [3, 7])).toEqual([3, 7]);
    expect(allocateProportionally(0, [3, 7])).toEqual([0, 0]);
    expect(allocateProportionally(5, [0, 0])).toEqual([0, 0]);
  });

  it('adds up to the smaller of the total and the claims, within each claim (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 6 }),
        (total, weights) => {
          const out = allocateProportionally(total, weights);
          const sum = weights.reduce((a, b) => a + b, 0);
          expect(out.reduce((a, b) => a + b, 0)).toBe(Math.min(total, sum));
          out.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(weights[i] as number);
          });
        },
      ),
    );
  });
});

describe('reconcile: claims versus Guardian', () => {
  const claim = (outletId: string, productId: string, baId: string, claimed: number): ClaimRow => ({
    outletId,
    productId,
    baId,
    claimed,
  });
  const report = (outletId: string, productId: string, qty: number): GuardianRow => ({
    outletId,
    productId,
    qty,
  });

  it('verified is the smaller of the claim and Guardian, with the right status', () => {
    const rows = reconcile(
      [claim('o1', 'p1', 'b1', 5), claim('o1', 'p2', 'b1', 8), claim('o1', 'p3', 'b1', 4)],
      [report('o1', 'p1', 9), report('o1', 'p2', 6)],
    );
    const by = Object.fromEntries(rows.map((r) => [r.productId, r]));
    expect(by.p1).toMatchObject({
      claimed: 5,
      guardianQty: 9,
      verified: 5,
      diff: 0,
      status: 'SESUAI',
    });
    expect(by.p2).toMatchObject({
      claimed: 8,
      guardianQty: 6,
      verified: 6,
      diff: 2,
      status: 'MELEBIHI',
    });
    expect(by.p3).toMatchObject({
      claimed: 4,
      guardianQty: 0,
      verified: 0,
      diff: 4,
      status: 'TIDAK_ADA_DI_LAPORAN',
    });
  });

  it('a claim equal to Guardian is in line', () => {
    expect(reconcile([claim('o1', 'p1', 'b1', 5)], [report('o1', 'p1', 5)])[0]?.status).toBe(
      'SESUAI',
    );
  });

  it('sums repeated Guardian rows of one outlet and product', () => {
    const rows = reconcile(
      [claim('o1', 'p1', 'b1', 10)],
      [report('o1', 'p1', 4), report('o1', 'p1', 3)],
    );
    expect(rows[0]).toMatchObject({ guardianQty: 7, verified: 7, diff: 3, status: 'MELEBIHI' });
  });

  it('a row with quantity 0 counts as present, not as missing', () => {
    expect(reconcile([claim('o1', 'p1', 'b1', 3)], [report('o1', 'p1', 0)])[0]).toMatchObject({
      status: 'MELEBIHI',
      verified: 0,
    });
  });

  it('shares Guardian quantity between BAs who claimed the same outlet and product', () => {
    const rows = reconcile(
      [claim('o1', 'p1', 'b1', 6), claim('o1', 'p1', 'b2', 4)],
      [report('o1', 'p1', 5)],
    );
    expect(rows.map((r) => [r.baId, r.verified])).toEqual([
      ['b1', 3],
      ['b2', 2],
    ]);
    expect(rows.reduce((s, r) => s + r.verified, 0)).toBe(5);
  });

  it('keeps Guardian lines nobody claimed, with no BA', () => {
    const rows = reconcile([], [report('o1', 'p1', 9)]);
    expect(rows).toEqual([
      {
        outletId: 'o1',
        productId: 'p1',
        baId: null,
        claimed: 0,
        guardianQty: 9,
        verified: 0,
        diff: 0,
        status: 'SESUAI',
      },
    ]);
  });

  it('verified never exceeds the claim or Guardian, and claimed = verified + diff (property)', () => {
    const arbClaims = fc.array(
      fc.record({
        outletId: fc.constantFrom('o1', 'o2'),
        productId: fc.constantFrom('p1', 'p2', 'p3'),
        baId: fc.constantFrom('b1', 'b2', 'b3'),
        claimed: fc.integer({ min: 1, max: 40 }),
      }),
      { maxLength: 12 },
    );
    const arbReport = fc.array(
      fc.record({
        outletId: fc.constantFrom('o1', 'o2'),
        productId: fc.constantFrom('p1', 'p2', 'p3'),
        qty: fc.integer({ min: 0, max: 60 }),
      }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(arbClaims, arbReport, (claims, guardian) => {
        // one claim per outlet, product and BA, as the database grouping gives
        const merged = new Map<string, ClaimRow>();
        for (const c of claims) {
          const k = `${c.outletId}|${c.productId}|${c.baId}`;
          const prev = merged.get(k);
          merged.set(k, prev ? { ...prev, claimed: prev.claimed + c.claimed } : c);
        }
        for (const r of reconcile([...merged.values()], guardian)) {
          expect(r.verified).toBeLessThanOrEqual(r.claimed);
          if (r.baId !== null) {
            expect(r.verified).toBeLessThanOrEqual(r.guardianQty);
            expect(r.claimed).toBe(r.verified + r.diff);
            expect(r.status === 'SESUAI').toBe(r.diff === 0 && r.status !== 'TIDAK_ADA_DI_LAPORAN');
          }
        }
      }),
    );
  });

  it('summarizes the verified share', () => {
    expect(
      verifiedSummary([
        { claimed: 10, verified: 7 },
        { claimed: 10, verified: 10 },
      ]),
    ).toEqual({
      claimed: 20,
      verified: 17,
      ratio: 0.85,
    });
    expect(verifiedSummary([]).ratio).toBeNull();
  });
});
