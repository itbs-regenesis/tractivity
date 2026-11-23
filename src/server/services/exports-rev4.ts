import { and, asc, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { competitorTagText } from '@/domain/competitor';
import type { ScorecardField } from '@/domain/scorecard';
import type { Db } from '../db/client';
import { outlets, regions, scorecards, users } from '../db/schema';
import { classifyStores, getClassificationConfig } from './classification';
import type { Cell, Table } from './exports';
import { MAX_EXPORT_ROWS, wib } from './exports-data';
import { listMovements } from './ops';
import { getAllStockLines } from './store-stock';

type Range = { from: string; to: string };
type Scope = { regionId?: string | undefined; outletId?: string | undefined };

const STOCK_SOURCE: Record<string, string> = {
  BA_OPEN: 'DA, stok awal',
  BA_CLOSE: 'DA, stok akhir',
  SPV: 'SPV, kunjungan',
};
const STATUS: Record<string, string> = { OUT: 'Habis', LOW: 'Menipis', OK: 'Aman' };

/** One row per scorecard, one column per question that appears in the period (in form order). */
export async function scorecardsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const filler = alias(users, 'filler');
  const conditions: SQL[] = [
    gte(scorecards.businessDate, range.from),
    lte(scorecards.businessDate, range.to),
  ];
  if (scope.outletId) conditions.push(eq(scorecards.outletId, scope.outletId));
  if (scope.regionId) conditions.push(eq(outlets.regionId, scope.regionId));
  const rows = await db
    .select({
      card: scorecards,
      outletName: outlets.name,
      regionName: regions.name,
      by: filler.fullName,
    })
    .from(scorecards)
    .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(filler, eq(filler.id, scorecards.visitedBy))
    .where(and(...conditions))
    .orderBy(desc(scorecards.businessDate), asc(outlets.name))
    .limit(MAX_EXPORT_ROWS);

  const questions = new Map<string, ScorecardField>();
  for (const r of rows) {
    for (const f of r.card.fieldsSnapshot) if (!questions.has(f.key)) questions.set(f.key, f);
  }
  const ordered = [...questions.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  const show = (value: unknown, field: ScorecardField, photos: number): Cell => {
    if (field.kind === 'PHOTO') return photos;
    if (value === null || value === undefined || value === '') return null;
    if (value === 'YA') return 'Ya';
    if (value === 'TIDAK') return 'Tidak';
    if (typeof value === 'object') {
      return Object.entries(value as Record<string, string>)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ');
    }
    return typeof value === 'number' ? value : String(value);
  };
  return {
    name: 'Scorecard toko',
    headers: [
      'Tanggal',
      'Toko',
      'Wilayah',
      'Pengisi',
      'Jumlah Ya',
      'Pertanyaan Ya/Tidak',
      'Skor (%)',
      'Foto',
      'Dicatat (WIB)',
      ...ordered.map((f) => f.label),
    ],
    rows: rows.map((r) => [
      r.card.businessDate,
      r.outletName,
      r.regionName,
      r.by,
      r.card.yesCount,
      r.card.yesTotal,
      r.card.yesTotal > 0 ? Math.round((r.card.yesCount / r.card.yesTotal) * 1000) / 10 : null,
      r.card.photoCount,
      wib(r.card.recordedAt),
      ...ordered.map((f) => show(r.card.answers[f.key], f, r.card.photoCount)),
    ]),
  };
}

export async function movementsTable(db: Db, range: Range, scope: Scope): Promise<Table> {
  const all = await listMovements(db, { outletId: scope.outletId, limit: 200 });
  const inRange = all.items.filter((m) => {
    const day = wib(new Date(m.occurredAt))?.slice(0, 10) ?? '';
    return day >= range.from && day <= range.to;
  });
  return {
    name: 'Pengiriman dan pemindahan stok',
    headers: ['Waktu (WIB)', 'Jenis', 'Dari', 'Ke', 'Produk', 'Jumlah', 'Catatan', 'Dicatat oleh'],
    rows: inRange.map((m) => [
      wib(new Date(m.occurredAt)),
      m.kind === 'DELIVERY' ? 'Pengiriman masuk' : 'Pemindahan',
      m.fromOutletName,
      m.toOutletName,
      m.productName,
      m.qty,
      m.note,
      m.recordedByName,
    ]),
  };
}

export async function realtimeStockTable(db: Db, now: Date): Promise<Table> {
  const lines = await getAllStockLines(db, now);
  return {
    name: 'Stok realtime',
    headers: [
      'Toko',
      'Wilayah',
      'Produk',
      'Range',
      'Stok perkiraan',
      'Dihitung',
      'Terjual sejak itu',
      'Pengiriman dan pemindahan sejak itu',
      'Waktu hitung (WIB)',
      'Sumber',
      'Status',
    ],
    rows: lines.map((l) => [
      l.outletName,
      l.regionName,
      l.productName,
      l.range,
      l.qty,
      l.countedQty,
      l.soldSince,
      l.movedSince,
      wib(new Date(l.countedAt)),
      STOCK_SOURCE[l.source] ?? l.source,
      STATUS[l.status] ?? l.status,
    ]),
  };
}

export async function classificationTable(db: Db, now: Date): Promise<Table> {
  const [result, config] = await Promise.all([
    classifyStores(db, now),
    getClassificationConfig(db),
  ]);
  const variables = config.variables.filter((v) => v.isActive);
  return {
    name: 'Klasifikasi toko',
    headers: [
      'Toko',
      'Nama Guardian',
      'Wilayah',
      'Kelas',
      'Kelas manual',
      'Hasil aturan',
      'Aturan yang cocok',
      'Catatan kelas manual',
      ...variables.map((v) => v.label),
    ],
    rows: result.stores.map((s) => [
      s.outletName,
      s.guardianName,
      s.regionName,
      s.classCode,
      s.manual ? 'Ya' : 'Tidak',
      s.computedClassCode,
      s.manual ? null : s.ruleName,
      s.manual?.note ?? null,
      ...variables.map((v): Cell => {
        const value = s.values[v.key];
        return typeof value === 'boolean' ? (value ? 'Ya' : 'Tidak') : (value ?? null);
      }),
    ]),
  };
}

export const competitorTagsText = (tags: readonly string[]): string | null =>
  tags.length > 0 ? tags.map(competitorTagText).join('; ') : null;
