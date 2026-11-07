import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import { neutralizeCell } from '@/domain/csv';
import { AppError } from '@/domain/errors';
import type { AnalyticsQuery } from '@/lib/api-schemas-dash';
import { id as t } from '@/lib/i18n/id';
import { idExport } from '@/lib/i18n/id-export';
import type { Db } from '../db/client';
import { checkRange, rankBas, rankOutlets, rankProducts, rankRegions } from './analytics';
import {
  auditTable,
  customersTable,
  dailyStockTable,
  kpisTable,
  outletsTable,
  productsTable,
  shiftsTable,
  stockVisitsTable,
  targetsTable,
  trafficTable,
  usersTable,
  wib,
} from './exports-data';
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
  'data-traffic',
  'stok-toko',
  'hari-kerja',
  'stok-harian',
  'pelanggan',
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
  'log-audit',
] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/**
 * Downloads only the Manager may take: they hold personal data of customers or staff, the
 * settings of the business or the audit trail. Everything else is open to the SPV as well.
 */
export const MANAGER_ONLY_EXPORTS: readonly ExportKind[] = [
  'pelanggan',
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
  'log-audit',
];
export const isManagerOnlyExport = (kind: ExportKind): boolean =>
  MANAGER_ONLY_EXPORTS.includes(kind);

/** Data that does not depend on the period: the master data and the accounts. */
export const WHOLE_EXPORTS: readonly ExportKind[] = [
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
];

/** The kinds that make up "all data" for a role, in the order of the sheets. */
export function allExportKinds(role: 'MANAGER' | 'SPV'): ExportKind[] {
  const order: ExportKind[] = [
    'log-penjualan',
    'pelanggan',
    'data-traffic',
    'stok-toko',
    'hari-kerja',
    'stok-harian',
    'ranking-ba',
    'ranking-outlet',
    'ranking-region',
    'ranking-produk',
    'pengguna',
    'wilayah-outlet',
    'produk',
    'kpi',
    'target',
    'log-audit',
  ];
  return order.filter((kind) => role === 'MANAGER' || !isManagerOnlyExport(kind));
}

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
  return toXlsxBook([table]);
}

/** One Excel file with a sheet per table (names are cut to 31 characters and made unique). */
export async function toXlsxBook(tables: readonly Table[]): Promise<Uint8Array> {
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
  const used = new Set<string>();
  for (const table of tables) {
    let name = table.name.slice(0, 31);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${table.name.slice(0, 28)} ${n}`;
    used.add(name.toLowerCase());
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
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
  }
  await workbook.commit();
  await finished;
  return new Uint8Array(Buffer.concat(chunks));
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

  if (isManagerOnlyExport(kind) && actor.role !== 'MANAGER') throw new AppError('FORBIDDEN');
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
      // the Manager also gets the customer; the SPV gets the same file without names and numbers
      const withCustomer = actor.role === 'MANAGER';
      const x = idExport.h;
      return {
        name: t.exports.names.salesLog,
        headers: [
          h.date,
          h.time,
          h.ba,
          h.outlet,
          h.product,
          h.qty,
          h.status,
          h.voidReason,
          x.captured,
          x.recordedBy,
          ...(withCustomer ? [x.customerStatus, x.customerName, x.customerPhone] : []),
        ],
        rows: lines.map((l) => [
          l.businessDate,
          l.serverTime,
          l.baName,
          l.outletName,
          l.productName,
          l.qty,
          l.voided ? h.statusVoid : h.statusActive,
          l.voidReason,
          wib(l.clientTime ? new Date(l.clientTime) : null),
          l.createdByName,
          ...(withCustomer
            ? [
                l.customerStatus === 'NONE'
                  ? x.customerNone
                  : l.customerStatus === 'DECLINED'
                    ? x.customerDeclined
                    : x.customerRecorded,
                l.customerName,
                l.customerPhone,
              ]
            : []),
        ]),
      };
    }
    case 'data-traffic':
      return trafficTable(db, range, filter);
    case 'stok-toko':
      return stockVisitsTable(db, range, filter);
    case 'hari-kerja':
      return shiftsTable(db, range, filter);
    case 'stok-harian':
      return dailyStockTable(db, range, filter);
    case 'pelanggan':
      return customersTable(db, range, filter);
    case 'pengguna':
      return usersTable(db);
    case 'wilayah-outlet':
      return outletsTable(db);
    case 'produk':
      return productsTable(db);
    case 'kpi':
      return kpisTable(db);
    case 'target':
      return targetsTable(db);
    case 'log-audit':
      return auditTable(db, range);
    default:
      throw new AppError('NOT_FOUND');
  }
}
