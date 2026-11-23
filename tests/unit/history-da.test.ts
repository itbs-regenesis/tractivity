import { describe, expect, it } from 'vitest';
import { type HistoryCell, type HistoryGrid, readNameMap } from '@/domain/history/common';
import { competitorTagsOf, planDaHistory, resolveWorkDate } from '@/domain/history/da';

const PRODUCTS = ['Serum A 30ml', 'Gel B 150ml', 'Micellar C 200ml'];

const HEADER: HistoryCell[] = [
  'Timestamp',
  'Nama DA (Dermo Advisor)',
  'Absen kerja hari ini ',
  'Lokasi Store Jaga hari ini (pilih salah-satu)',
  'Jumlah Traffic Pelanggan ke Area Derma (Isi angka)',
  'Jumlah Pelanggan di dekati DA dan dijelaskan URIAGE (Isi angka)',
  'Jumlah Pelanggan Transaksi URIAGE (isi angka)',
  ...PRODUCTS.map((p) => `List Produk Terjual hari ini [${p}]`),
  ...PRODUCTS.map((p) => `Stok barang per closing per hari ini di store [${p}]`),
  'Sudah berapa lama stock kosong (Jika ada):\n',
  'Kompetitor Activity (LRP, Bioderma, Cethapil, dll) - Promo, GWP, dll.',
  'Jadwal Shift',
  'Alasan tidak hadir',
  'Tanggal hari ini',
];

// wall clock Date: the UTC components are the Jakarta reading
const wall = (iso: string) => new Date(`${iso}Z`);

type RowInput = {
  at?: string;
  name?: string | null;
  attendance?: string;
  store?: string | null;
  traffic?: HistoryCell;
  approached?: HistoryCell;
  transactions?: HistoryCell;
  sold?: HistoryCell[];
  stock?: HistoryCell[];
  stockOut?: string | null;
  competitor?: string | null;
  shift?: string | null;
  reason?: string | null;
  typed?: string | null;
};

function row(r: RowInput): HistoryCell[] {
  return [
    wall(r.at ?? '2026-11-10T20:00:00'),
    r.name === undefined ? 'Bobby' : r.name,
    r.attendance ?? 'Masuk kerja',
    r.store === undefined ? 'Mall A' : r.store,
    r.traffic === undefined ? 10 : r.traffic,
    r.approached === undefined ? 5 : r.approached,
    r.transactions === undefined ? 1 : r.transactions,
    ...(r.sold ?? [1, 0, 0]),
    ...(r.stock ?? [5, 4, 3]),
    r.stockOut ?? null,
    r.competitor ?? null,
    r.shift === undefined ? 'Pagi (08.00 - 17.00)' : r.shift,
    r.reason ?? null,
    r.typed === undefined ? wall('2026-11-10T00:00:00') : r.typed === null ? null : wall(r.typed),
  ];
}

const maps = {
  outlets: readNameMap(
    'nama_di_form,usulan_outlet_master,keyakinan,keputusan_anda\nMall A,GUARD MALL A,HIGH,\nMall B,GUARD MALL B,CONFIRM,TERIMA\nMall C,GUARD MALL C,CONFIRM,\n',
  ),
  bas: readNameMap(
    'nama_di_form,usulan_username,keyakinan,keputusan_anda\nBobby,bobi,HIGH,\nDessy,desi,HIGH,\n',
  ),
  products: readNameMap(
    'nama_di_form,usulan_sku_master,keyakinan,keputusan_anda\nSerum A 30ml,SERUM A,HIGH,\nGel B,GEL B,HIGH,\nMicellar C 200ml,(tidak ada),CONFIRM,LEWATI\n',
  ),
};

const plan = (...rows: HistoryCell[][]) => planDaHistory([HEADER, ...rows] as HistoryGrid, maps);

describe('mapping files', () => {
  it('accepts HIGH, TERIMA and overrides, and skips undecided CONFIRM rows', () => {
    expect(maps.outlets.get('mall a')).toEqual({ target: 'GUARD MALL A' });
    expect(maps.outlets.get('mall b')).toEqual({ target: 'GUARD MALL B' });
    expect(maps.outlets.get('mall c')).toMatchObject({ skip: true });
    expect(maps.products.get('micellar c 200ml')).toMatchObject({ skip: true });
    const override = readNameMap(
      'nama_di_form,usulan_x,keyakinan,keputusan_anda\nA,GUARD OLD,CONFIRM,GUARD NEW\n',
    );
    expect(override.get('a')).toEqual({ target: 'GUARD NEW' });
  });
});

describe('work date', () => {
  it('keeps a typed date inside the window', () => {
    expect(resolveWorkDate('2026-11-10', '2026-11-09')).toEqual({ date: '2026-11-09', flags: [] });
  });
  it('swaps day and month when only the swapped date is plausible', () => {
    expect(resolveWorkDate('2026-11-06', '2026-06-11')).toEqual({
      date: '2026-11-06',
      flags: ['TANGGAL_DITUKAR'],
    });
  });
  it('falls back to the submission date with a flag when nothing is plausible', () => {
    expect(resolveWorkDate('2026-11-06', '2025-01-30').flags).toEqual(['TANGGAL_TIDAK_WAJAR']);
    expect(resolveWorkDate('2026-11-06', null).flags).toEqual(['TANGGAL_KOSONG']);
  });
});

describe('Masuk rows', () => {
  it('writes one shift with derived opening stock (closing plus sold)', () => {
    const result = plan(row({ sold: [2, 1, 0], stock: [5, 4, 3] }));
    const shift = result.shifts[0];
    expect(shift?.sold).toEqual([
      { sku: 'SERUM A', qty: 2 },
      { sku: 'GEL B', qty: 1 },
    ]);
    expect(shift?.closing).toEqual([
      { sku: 'SERUM A', qty: 5 },
      { sku: 'GEL B', qty: 4 },
    ]);
    expect(shift?.opening).toEqual([
      { sku: 'SERUM A', qty: 7 },
      { sku: 'GEL B', qty: 5 },
    ]);
    expect(shift?.workShift).toBe('PAGI');
    expect(shift?.openedAt.toISOString()).toBe('2026-11-10T01:00:00.000Z');
    expect(shift?.closedAt.toISOString()).toBe('2026-11-10T10:00:00.000Z');
  });

  it('writes no stock when every closing value is blank or zero', () => {
    const result = plan(row({ stock: [0, null, 0] }));
    expect(result.shifts[0]?.closing).toEqual([]);
    expect(result.shifts[0]?.opening).toEqual([]);
    expect(result.shifts[0]?.flags).toContain('STOK_TIDAK_DAPAT_DIPASTIKAN');
  });

  it('drops a cell with two numbers and flags it', () => {
    const result = plan(row({ stock: ['3, 10', 4, 3] }));
    expect(result.shifts[0]?.closing.map((c) => c.sku)).toEqual(['GEL B']);
    expect(result.shifts[0]?.flags).toContain('SEL_AMBIGU');
  });

  it('flags a transaction count above the units and does not rebuild transactions', () => {
    const result = plan(row({ transactions: 4, sold: [1, 0, 0] }));
    expect(result.shifts[0]?.flags).toContain('TRANSAKSI_LEBIH_BANYAK_DARI_UNIT');
    expect(result.shifts[0]?.sold).toHaveLength(1);
    expect(result.shifts[0]?.traffic?.note).toContain('transaksi dilaporkan BA 4');
  });

  it('writes no traffic report when a count is text, and keeps the shift', () => {
    const result = plan(row({ traffic: 'Terlalu banyak orang' }));
    expect(result.shifts).toHaveLength(1);
    expect(result.shifts[0]?.traffic).toBeNull();
    expect(result.shifts[0]?.flags).toContain('TRAFFIC_TIDAK_LENGKAP');
  });

  it('ignores skipped products and reports them', () => {
    const result = plan(row({ stock: [5, 4, 9] }));
    expect(result.shifts[0]?.closing.map((c) => c.sku)).toEqual(['SERUM A', 'GEL B']);
    expect(result.unmappedProducts).toEqual([
      { name: 'Micellar C 200ml', rowsWithValue: 1, reason: 'Dilewati atas keputusan pemilik' },
    ]);
  });

  it('uses the fallback window and a flag when the shift is missing', () => {
    const result = plan(row({ shift: null }));
    expect(result.shifts[0]?.workShift).toBeNull();
    expect(result.shifts[0]?.flags).toContain('SHIFT_KOSONG');
    expect(result.shifts[0]?.openedAt.toISOString()).toBe('2026-11-10T02:00:00.000Z');
  });

  it('marks a report entered after the work day as late', () => {
    const result = plan(row({ at: '2026-11-11T09:00:00', typed: '2026-11-10T00:00:00' }));
    expect(result.shifts[0]?.late).toBe(true);
  });

  it('skips a BA or a store that the mapping does not accept', () => {
    const result = plan(row({ name: 'Orang Lain' }), row({ store: 'Mall C', name: 'Dessy' }));
    expect(result.shifts).toHaveLength(0);
    expect(result.outcomes.map((o) => o.outcome)).toEqual(['DILEWATI', 'DILEWATI']);
  });

  it('counts a row without a name as empty', () => {
    const result = plan(row({ name: null }));
    expect(result.emptyRows).toBe(1);
    expect(result.outcomes).toHaveLength(0);
  });
});

describe('collisions and days off', () => {
  it('keeps the later submission for the same BA and day', () => {
    const result = plan(
      row({ at: '2026-11-10T18:00:00', sold: [1, 0, 0] }),
      row({ at: '2026-11-10T21:00:00', sold: [3, 0, 0] }),
    );
    expect(result.shifts).toHaveLength(1);
    expect(result.shifts[0]?.sold[0]?.qty).toBe(3);
    expect(result.outcomes.filter((o) => o.outcome === 'DIGANTIKAN')).toHaveLength(1);
  });

  it('keeps one shift per outlet and day across BAs', () => {
    const result = plan(
      row({ name: 'Bobby', at: '2026-11-10T18:00:00' }),
      row({ name: 'Dessy', at: '2026-11-10T21:00:00' }),
    );
    expect(result.shifts).toHaveLength(1);
    expect(result.shifts[0]?.baUsername).toBe('desi');
    expect(result.outcomes.find((o) => o.outcome === 'DIGANTIKAN')?.flags).toContain(
      'TABRAKAN_TOKO',
    );
  });

  it('turns OFF into a non working day, never a shift, and flags a store entry', () => {
    const result = plan(row({ attendance: 'OFF - Sakit / Libur / izin', reason: 'Sakit' }));
    expect(result.shifts).toHaveLength(0);
    expect(result.offDays).toEqual([
      { sourceRow: 2, businessDate: '2026-11-10', baUsername: 'bobi', reason: 'Sakit' },
    ]);
    expect(result.outcomes[0]?.flags).toContain('LIBUR_TAPI_ADA_TOKO');
  });

  it('lets a Masuk row win over an OFF row of the same BA and day', () => {
    const result = plan(row({}), row({ attendance: 'OFF - Sakit / Libur / izin', store: null }));
    expect(result.shifts).toHaveLength(1);
    expect(result.offDays).toHaveLength(0);
    expect(result.outcomes.find((o) => o.outcome === 'KONFLIK')).toBeTruthy();
  });

  it('keeps one OFF row for the same BA and day', () => {
    const off = { attendance: 'OFF - Sakit / Libur / izin', store: null } as const;
    const result = plan(row(off), row({ ...off, at: '2026-11-10T21:00:00' }));
    expect(result.offDays).toHaveLength(1);
  });
});

describe('competitor tags', () => {
  it('derives a tag only for one brand and one activity', () => {
    expect(competitorTagsOf('LRP GWP 1jt')).toEqual(['LRP:GWP']);
    expect(competitorTagsOf('Cethapil promo')).toEqual(['CETAPHIL:PROMO']);
    expect(competitorTagsOf('LRP dan Bioderma promo')).toEqual([]);
    expect(competitorTagsOf('LRP promo dan GWP')).toEqual([]);
    expect(competitorTagsOf('tidak ada')).toEqual([]);
  });
});
