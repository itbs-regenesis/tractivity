import { describe, expect, it } from 'vitest';
import { readNameMap } from '@/domain/history/common';
import { planSalesReport } from '@/domain/history/sales-report';

const map = (rows: string[][]) =>
  readNameMap(
    ['nama_di_form,usulan_target,keyakinan,keputusan_anda', ...rows.map((r) => r.join(','))].join(
      '\n',
    ),
  );
const maps = {
  bas: map([
    ['Sutrisno', 'nino', 'HIGH', 'TERIMA'],
    ['Desi purwanti', 'desi', 'HIGH', 'TERIMA'],
  ]),
  outlets: map([
    ['AEON SENTUL', 'GUARD AEON MALL SENTUL CITY', 'HIGH', 'TERIMA'],
    ['GRAND INDONESIA', 'GUARD GRAND INDONESIA 2', 'HIGH', 'TERIMA'],
    ['LIPPO MALL PLUIT', 'GUARD MALL PLUIT', 'CONFIRM', ''],
  ]),
  products: map([
    ['URIAGE EAU THERMALE WATER 50ML', 'EAU THERMALE SP 50ML', 'HIGH', 'TERIMA'],
    ['URIAGE EAU THERMALE WATER 150ML', 'EAU THERMALE SP 150ML', 'HIGH', 'TERIMA'],
  ]),
};
const header = [
  'NAME SALESMAN',
  'OUTLET',
  'DATE',
  'NAME PRODUCT',
  'INCLUDE PRICE',
  'QTY',
  'SALES',
  'MONTH',
  'YEAR',
];
const line = (da: string, outlet: string, date: string, product: string, qty: number) => [
  da,
  outlet,
  new Date(`${date}T00:00:00Z`),
  product,
  120000,
  qty,
  120000 * qty,
  Number(date.slice(5, 7)),
  2026,
];

describe('the December 2026 report', () => {
  it('accepts the column NAMA DA and keeps the sales value of the file per DA and date', () => {
    const plan = planSalesReport(
      [
        ['NAMA DA', ...header.slice(1)],
        line('Sutrisno', 'AEON SENTUL', '2026-12-02', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'AEON SENTUL', '2026-12-02', 'URIAGE EAU THERMALE WATER 150ML', 2),
      ],
      maps,
      { month: '2026-12' },
    );
    expect(plan.units).toBe(3);
    expect(plan.fileValueIdr).toEqual({ 'nino|2026-12-02': 360000 });
  });
});

describe('unit prices taken from the file (D180)', () => {
  const at = (price: number, qty: number) => [
    'Sutrisno',
    'AEON SENTUL',
    new Date('2026-12-02T00:00:00Z'),
    'URIAGE EAU THERMALE WATER 50ML',
    price,
    qty,
    price * qty,
    12,
    2026,
  ];

  it('keeps the price per unit of each line, and two prices of one product stay two lines', () => {
    const plan = planSalesReport([header, at(122000, 2), at(120000, 1), at(122000, 1)], maps, {
      month: '2026-12',
      filePrices: true,
    });
    expect(plan.shifts[0]?.sold).toEqual([
      { sku: 'EAU THERMALE SP 50ML', qty: 3, unitPriceIdr: 122000 },
      { sku: 'EAU THERMALE SP 50ML', qty: 1, unitPriceIdr: 120000 },
    ]);
    expect(plan.units).toBe(4);
  });

  it('takes no price without the option', () => {
    const plan = planSalesReport([header, at(122000, 2)], maps, { month: '2026-12' });
    expect(plan.shifts[0]?.sold).toEqual([{ sku: 'EAU THERMALE SP 50ML', qty: 2 }]);
  });

  it('stops when a line has no whole rupiah price per unit', () => {
    const odd = at(122000, 3);
    odd[6] = 100000;
    const none = at(122000, 1);
    none[6] = '';
    for (const bad of [odd, none]) {
      expect(() =>
        planSalesReport([header, bad], maps, { month: '2026-12', filePrices: true }),
      ).toThrow(/row 2/);
    }
  });
});

describe('the DA sales report (October history)', () => {
  it('makes one closed day per DA and date, one sale with every product of the day, and ignores prices', () => {
    const plan = planSalesReport(
      [
        header,
        line('Sutrisno', 'AEON SENTUL', '2026-10-09', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'AEON SENTUL', '2026-10-09', 'URIAGE EAU THERMALE WATER 50ML', 2),
        line('Sutrisno', 'AEON SENTUL', '2026-10-09', 'URIAGE EAU THERMALE WATER 150ML', 1),
        line('Desi purwanti', 'GRAND INDONESIA', '2026-10-09', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Desi purwanti', 'GRAND INDONESIA', '2026-11-04', 'URIAGE EAU THERMALE WATER 50ML', 3),
      ],
      maps,
      { month: '2026-10' },
    );
    expect(plan.shifts).toHaveLength(2);
    const nino = plan.shifts.find((s) => s.baUsername === 'nino');
    expect(nino).toMatchObject({
      businessDate: '2026-10-09',
      outletName: 'GUARD AEON MALL SENTUL CITY',
      opening: [],
      closing: [],
      traffic: null,
      workShift: null,
    });
    expect(nino?.sold).toEqual([
      { sku: 'EAU THERMALE SP 50ML', qty: 3 },
      { sku: 'EAU THERMALE SP 150ML', qty: 1 },
    ]);
    // 10:00 to 22:00 Jakarta time is 03:00 to 15:00 UTC
    expect(nino?.openedAt.toISOString()).toBe('2026-10-09T03:00:00.000Z');
    expect(nino?.closedAt.toISOString()).toBe('2026-10-09T15:00:00.000Z');
    expect(plan.units).toBe(5);
    expect(plan.otherMonths).toBe(1);
    expect(plan.outcomes.filter((o) => o.outcome === 'DIIMPOR')).toHaveLength(4);
  });

  it('skips a line whose DA, store or product is not mapped, and a store still waiting for the owner', () => {
    const plan = planSalesReport(
      [
        header,
        line('Orang Lain', 'AEON SENTUL', '2026-10-10', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'TOKO BARU', '2026-10-10', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'LIPPO MALL PLUIT', '2026-10-11', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'AEON SENTUL', '2026-10-12', 'PRODUK TAK DIKENAL', 1),
      ],
      maps,
      { month: '2026-10' },
    );
    expect(plan.shifts).toEqual([]);
    expect(plan.outcomes.map((o) => o.outcome)).toEqual([
      'DILEWATI',
      'DILEWATI',
      'DILEWATI',
      'DILEWATI',
    ]);
    expect(plan.outcomes[2]?.reason).toContain('belum diputuskan');
    expect(plan.unmappedProducts).toEqual([
      { name: 'PRODUK TAK DIKENAL', rowsWithValue: 1, reason: 'Produk tidak dipetakan' },
    ]);
  });

  it('refuses two stores for one DA on one day and two DA in one store on one day', () => {
    const plan = planSalesReport(
      [
        header,
        line('Sutrisno', 'AEON SENTUL', '2026-10-15', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'GRAND INDONESIA', '2026-10-15', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Desi purwanti', 'GRAND INDONESIA', '2026-10-16', 'URIAGE EAU THERMALE WATER 50ML', 1),
        line('Sutrisno', 'GRAND INDONESIA', '2026-10-16', 'URIAGE EAU THERMALE WATER 50ML', 1),
      ],
      maps,
      { month: '2026-10' },
    );
    expect(plan.outcomes.filter((o) => o.outcome === 'KONFLIK')).toHaveLength(3);
    expect(plan.shifts.map((s) => s.baUsername)).toEqual(['desi']);
  });

  it('refuses a quantity that is not a whole number from 1 to 50, and names a missing column', () => {
    const plan = planSalesReport(
      [header, line('Sutrisno', 'AEON SENTUL', '2026-10-20', 'URIAGE EAU THERMALE WATER 50ML', 0)],
      maps,
      { month: '2026-10' },
    );
    expect(plan.outcomes[0]?.reason).toContain('Jumlah tidak wajar');
    expect(() => planSalesReport([['NAMA', 'TOKO']], maps, { month: '2026-10' })).toThrow(
      /NAME SALESMAN/,
    );
  });
});
