import ExcelJS from 'exceljs';
import { AppError } from '@/domain/errors';
import type { AnalyticsQuery } from '@/lib/api-schemas-dash';
import { id as t } from '@/lib/i18n/id';
import type { Db } from '../db/client';
import { checkRange, rankBas, rankOutlets, rankProducts, rankRegions } from './analytics';
import { listSales } from './sales';
import type { Actor } from './users';

export type Cell = string | number | null;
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
    const text = value === null ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [table.headers, ...table.rows].map((row) => row.map(cell).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

export async function toXlsx(table: Table): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(table.name.slice(0, 31));
  sheet.addRow(table.headers).font = { bold: true };
  for (const row of table.rows) sheet.addRow(row);
  sheet.columns.forEach((column, index) => {
    const widest = Math.max(
      String(table.headers[index] ?? '').length,
      ...table.rows.slice(0, 200).map((r) => String(r[index] ?? '').length),
    );
    column.width = Math.min(48, Math.max(10, widest + 2));
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

const oneDecimal = (value: number): number => Math.floor(value * 10 + 1e-9) / 10;

export async function buildTable(
  db: Db,
  actor: Actor,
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
      const rows: Cell[][] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 500; guard++) {
        const page = await listSales(db, {
          actor,
          from,
          to,
          baId: filter.baId,
          outletId: filter.outletId,
          regionId: filter.regionId,
          voided: 'include',
          limit: 100,
          cursor,
        });
        for (const sale of page.items) {
          for (const item of sale.items) {
            rows.push([
              sale.businessDate,
              sale.serverTime,
              sale.baName,
              sale.outletName,
              item.productName,
              item.qty,
              sale.voidedAt ? h.statusVoid : h.statusActive,
              sale.voidReason,
            ]);
          }
        }
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return {
        name: t.exports.names.salesLog,
        headers: [h.date, h.time, h.ba, h.outlet, h.product, h.qty, h.status, h.voidReason],
        rows,
      };
    }
    default:
      throw new AppError('NOT_FOUND');
  }
}
