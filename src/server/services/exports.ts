import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import { neutralizeCell } from '@/domain/csv';
import { AppError } from '@/domain/errors';
import type { AnalyticsQuery } from '@/lib/api-schemas-dash';
import { id as t } from '@/lib/i18n/id';
import type { Db } from '../db/client';
import { checkRange, rankBas, rankOutlets, rankProducts, rankRegions } from './analytics';
import { salesLogRows } from './sales';
import type { Actor } from './users';

export type Cell = string | number | null;

/** A text cell made safe for a spreadsheet; numbers and empty cells pass through. */
const safe = (value: Cell): Cell => (typeof value === 'string' ? neutralizeCell(value) : value);
export type Table = { name: string; headers: string[]; rows: Cell[][] };

export const EXPORT_KINDS = [
  'ranking-ba',
  'ranking-outlet',
  'ranking-region',
  'ranking-produk',
  'log-penjualan',
] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** CSV text that Excel opens correctly: UTF-8 with a BOM, comma separated, quotes doubled. */
export function toCsv(table: Table): string {
  const cell = (value: Cell): string => {
    const text = value === null ? '' : String(safe(value));
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [table.headers, ...table.rows].map((row) => row.map(cell).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/**
 * An Excel file written row by row (ExcelJS streaming writer): each row is compressed and let go as
 * soon as it is added, so a year of sales needs a few megabytes, not the hundreds that a whole
 * in-memory workbook needs (four such downloads at once ran a 384 MB heap out of memory).
 */
export async function toXlsx(table: Table): Promise<Uint8Array> {
  const out = new PassThrough();
  const chunks: Buffer[] = [];
  out.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    out.on('end', resolve);
    out.on('error', reject);
  });

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: out,
    useSharedStrings: false,
    useStyles: true,
  });
  const sheet = workbook.addWorksheet(table.name.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = table.headers.map((header, index) => {
    const widest = Math.max(
      header.length,
      ...table.rows.slice(0, 200).map((r) => String(r[index] ?? '').length),
    );
    return { header, width: Math.min(48, Math.max(10, widest + 2)) };
  });
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).commit();
  for (const row of table.rows) sheet.addRow(row.map(safe)).commit();
  await sheet.commit();
  await workbook.commit();
  await finished;
  return new Uint8Array(Buffer.concat(chunks));
}

const oneDecimal = (value: number): number => Math.floor(value * 10 + 1e-9) / 10;

export async function buildTable(
  db: Db,
  _actor: Actor,
  kind: ExportKind,
  filter: AnalyticsQuery,
): Promise<Table> {
  const { from, to } = checkRange(filter.from, filter.to);
  const range = { ...filter, from, to };
  const h = t.exports.headers;

  switch (kind) {
    case 'ranking-ba': {
      const rows = await rankBas(db, range);
      return {
        name: t.exports.names.rankingBa,
        headers: [h.rank, h.ba, h.region, h.units, h.transactions, h.activeDays, h.unitsPerDay],
        rows: rows.map((r, i) => [
          i + 1,
          r.baName,
          r.regionName,
          r.units,
          r.transactions,
          r.activeDays,
          oneDecimal(r.unitsPerActiveDay),
        ]),
      };
    }
    case 'ranking-outlet': {
      const rows = await rankOutlets(db, range);
      return {
        name: t.exports.names.rankingOutlet,
        headers: [h.rank, h.outlet, h.region, h.units, h.transactions, h.activeDays],
        rows: rows.map((r, i) => [
          i + 1,
          r.outletName,
          r.regionName,
          r.units,
          r.transactions,
          r.activeDays,
        ]),
      };
    }
    case 'ranking-region': {
      const rows = await rankRegions(db, range);
      return {
        name: t.exports.names.rankingRegion,
        headers: [h.rank, h.region, h.units, h.transactions, h.activeBas],
        rows: rows.map((r, i) => [i + 1, r.regionName, r.units, r.transactions, r.activeBas]),
      };
    }
    case 'ranking-produk': {
      const rows = await rankProducts(db, { ...range, limit: 50 });
      return {
        name: t.exports.names.rankingProduct,
        headers: [h.rank, h.product, h.range, h.units],
        rows: rows.map((r, i) => [i + 1, r.productName, r.range, r.units]),
      };
    }
    case 'log-penjualan': {
      const lines = await salesLogRows(db, {
        from,
        to,
        baId: filter.baId,
        outletId: filter.outletId,
        regionId: filter.regionId,
      });
      return {
        name: t.exports.names.salesLog,
        headers: [h.date, h.time, h.ba, h.outlet, h.product, h.qty, h.status, h.voidReason],
        rows: lines.map((l) => [
          l.businessDate,
          l.serverTime,
          l.baName,
          l.outletName,
          l.productName,
          l.qty,
          l.voided ? h.statusVoid : h.statusActive,
          l.voidReason,
        ]),
      };
    }
    default:
      throw new AppError('NOT_FOUND');
  }
}
