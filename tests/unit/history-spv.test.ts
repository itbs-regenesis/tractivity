import { describe, expect, it } from 'vitest';
import { type HistoryCell, type HistoryGrid, readNameMap } from '@/domain/history/common';
import { planDaHistory } from '@/domain/history/da';
import { planSpvHistory } from '@/domain/history/spv';

const PRODUCTS = ['Serum A 30ml', 'Gel B 150ml', 'Micellar C 200ml'];
const HEADER: HistoryCell[] = [
  'Timestamp',
  'Lokasi Store',
  'Hari Kunjungan',
  'Planogram apakah sudah sesuai?',
  'Header Apakah ada logo URIAGE?',
  'Hero Product Eye level (cica daily & thermal water)?',
  'Price tag sudah benar?',
  'Tester tersedia?',
  'Stock lengkap untuk semua SKU?',
  ...PRODUCTS.map((p) => `Stok barang per hari ini kunjungan di store [${p}]`),
  'Foto Planogram Shelf',
  'Catatan perihal planogram yang belum sesuai ataupun lainnya',
  'Apakah ada promosi URIAGE dilokasi store (i.e End gondola)\n',
  'Foto Promosi  URIAGE (End gondola)',
  'Catatan perihal foto promosi sedang berjalan (cth. Ketidaksesuaian)',
  'Estimasi traffic store area Derma di weekday (Senin - Jumat)  - Per info store manager',
  'Estimasi traffic store area Derma di weeend (Sabtu - Minggu)  - Per info store manager',
  'Klasifikasi store category',
  'Data sales bulanan [LRP]',
  'Data sales bulanan [BIODERMA]',
  'Data sales bulanan [CETHAPIL]',
  'Data sales bulanan [LABORE]',
  'Data sales bulanan [ERHA]',
];
const wall = (iso: string) => new Date(`${iso}Z`);

function row(over: Partial<Record<string, HistoryCell>> = {}, stock: HistoryCell[] = [4, 3, 2]) {
  const v = {
    at: wall('2026-11-09T12:02:36'),
    store: 'Mall A',
    day: 'Senin',
    q1: 'Ya',
    q2: 'Tidak',
    q3: 'Ya',
    q4: 'Ya',
    q5: 'Tidak',
    q6: 'Tidak',
    photo: 'https://drive.google.com/open?id=AAA',
    note: 'Header menunggu kiriman',
    promo: 'Ya',
    promoPhoto: 'https://drive.google.com/open?id=BBB',
    promoNote: null,
    weekday: 45,
    weekend: 110,
    tier: 'Tier A',
    lrp: '>40jt',
    bio: '10jt<',
    ceta: '25-40jt',
    labore: null,
    erha: 'bukan rentang',
    ...over,
  };
  return [
    v.at,
    v.store,
    v.day,
    v.q1,
    v.q2,
    v.q3,
    v.q4,
    v.q5,
    v.q6,
    ...stock,
    v.photo,
    v.note,
    v.promo,
    v.promoPhoto,
    v.promoNote,
    v.weekday,
    v.weekend,
    v.tier,
    v.lrp,
    v.bio,
    v.ceta,
    v.labore,
    v.erha,
  ] as HistoryCell[];
}

const maps = {
  outlets: readNameMap(
    'nama_di_form,usulan_outlet_master,keyakinan,keputusan_anda\nMall A,GUARD MALL A,HIGH,\nMall X,GUARD MALL X,CONFIRM,\n',
  ),
  products: readNameMap(
    'nama_di_form,usulan_sku_master,keyakinan,keputusan_anda\nSerum A 30ml,SERUM A,HIGH,\nGel B,GEL B,HIGH,\nMicellar C 200ml,(tidak ada),CONFIRM,LEWATI\n',
  ),
};
const plan = (...rows: HistoryCell[][]) => planSpvHistory([HEADER, ...rows] as HistoryGrid, maps);

describe('SPV visit plan', () => {
  it('builds the scorecard answers with photo links in the notes', () => {
    const visit = plan(row()).visits[0];
    expect(visit?.answers).toMatchObject({
      planogram_sesuai: 'YA',
      header_logo: 'TIDAK',
      hero_eye_level: 'YA',
      price_tag: 'YA',
      tester_tersedia: 'TIDAK',
      stok_lengkap: 'TIDAK',
      ada_promosi: 'YA',
      traffic_weekday: 45,
      traffic_weekend: 110,
    });
    expect(visit?.answers.catatan_planogram).toBe(
      'Header menunggu kiriman\nTautan foto planogram (data history): https://drive.google.com/open?id=AAA',
    );
    expect(visit?.answers.catatan_promosi).toBe(
      'Tautan foto promosi (data history): https://drive.google.com/open?id=BBB',
    );
    expect(visit?.answers.foto_planogram).toBeUndefined();
  });

  it('maps competitor bands and drops unknown ones with a flag', () => {
    const visit = plan(row()).visits[0];
    expect(visit?.answers.sales_kompetitor).toEqual({
      LRP: '>40 jt',
      BIODERMA: '<10 jt',
      CETAPHIL: '25-40 jt',
    });
    expect(visit?.flags).toContain('RENTANG_SALES_TIDAK_DIKENAL');
  });

  it('keeps the tier and flags an unknown one', () => {
    expect(plan(row()).visits[0]?.tier).toBe('Tier A');
    const odd = plan(row({ tier: 'Gold' })).visits[0];
    expect(odd?.tier).toBeNull();
    expect(odd?.flags).toContain('TIER_TIDAK_DIKENAL');
  });

  it('counts stock for mapped products only and drops ambiguous cells', () => {
    const result = plan(row({}, ['3, 10', 5, 9])).visits[0];
    expect(result?.stock).toEqual([{ sku: 'GEL B', qty: 5 }]);
    expect(result?.flags).toContain('SEL_AMBIGU');
    expect(result?.flags).toContain('PRODUK_TIDAK_DIPETAKAN_ADA_ISI');
  });

  it('flags a visit without any stock count', () => {
    const result = plan(row({}, [null, null, null])).visits[0];
    expect(result?.stock).toEqual([]);
    expect(result?.flags).toContain('TANPA_STOK');
  });

  it('skips a store the mapping does not accept and counts blank rows', () => {
    const result = plan(
      row({ store: 'Mall X' }),
      row({ store: 'Tidak Ada' }),
      row({ store: null }),
    );
    expect(result.visits).toHaveLength(0);
    expect(result.outcomes.map((o) => o.outcome)).toEqual(['DILEWATI', 'DILEWATI']);
    expect(result.emptyRows).toBe(1);
  });

  it('turns the form time into the real instant and the Jakarta business date', () => {
    const visit = plan(row()).visits[0];
    expect(visit?.capturedAt.toISOString()).toBe('2026-11-09T05:02:36.000Z');
    expect(visit?.businessDate).toBe('2026-11-09');
  });

  it('cuts a note that would pass the field limit and says so', () => {
    const visit = plan(row({ note: 'x'.repeat(1200) })).visits[0];
    expect(String(visit?.answers.catatan_planogram).length).toBe(1000);
    expect(visit?.flags).toContain('CATATAN_DIPOTONG');
  });
});

describe('owner exclusions of Dermo Advisor rows', () => {
  it('skips the listed source rows with a clear reason', () => {
    const header: HistoryCell[] = [
      'Timestamp',
      'Nama DA (Dermo Advisor)',
      'Absen kerja hari ini ',
      'Lokasi Store Jaga hari ini (pilih salah-satu)',
      'Jumlah Traffic Pelanggan ke Area Derma (Isi angka)',
      'Jumlah Pelanggan di dekati DA dan dijelaskan URIAGE (Isi angka)',
      'Jumlah Pelanggan Transaksi URIAGE (isi angka)',
      'List Produk Terjual hari ini [Serum A 30ml]',
      'Stok barang per closing per hari ini di store [Serum A 30ml]',
      'Sudah berapa lama stock kosong (Jika ada):\n',
      'Kompetitor Activity (LRP, Bioderma, Cethapil, dll) - Promo, GWP, dll.',
      'Jadwal Shift',
      'Alasan tidak hadir',
      'Tanggal hari ini',
    ];
    const off: HistoryCell[] = [
      wall('2026-11-07T10:00:00'),
      'Dessy',
      'OFF - Sakit / Libur / izin',
      'Mall A',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      'Libur',
      wall('2026-11-07T00:00:00'),
    ];
    const result = planDaHistory(
      [header, off] as HistoryGrid,
      {
        outlets: maps.outlets,
        bas: readNameMap(
          'nama_di_form,usulan_username,keyakinan,keputusan_anda\nDessy,desi,HIGH,\n',
        ),
        products: maps.products,
      },
      { excludeRows: new Set([2]) },
    );
    expect(result.offDays).toHaveLength(0);
    expect(result.outcomes[0]).toMatchObject({
      outcome: 'DILEWATI',
      reason: 'Dikecualikan atas keputusan pemilik',
    });
  });
});
