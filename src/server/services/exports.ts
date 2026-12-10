import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import { neutralizeCell } from '@/domain/csv';
import { isManagerRole, type UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { MANAGER_ONLY_EXPORT_KINDS } from '@/domain/export-access';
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
import {
  attainmentTable,
  eventDiscountsTable,
  eventsTable,
  salesValueTable,
} from './exports-events';
import {
  classificationTable,
  movementsTable,
  realtimeStockTable,
  scorecardsTable,
} from './exports-rev4';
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
  'scorecard',
  'pemindahan-stok',
  'stok-realtime',
  'klasifikasi',
  'nominal-penjualan',
  'capaian-da',
  'event-promo',
  'event-diskon',
] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/**
 * Downloads only the Manager may take: they hold personal data of customers or staff, the
 * settings of the business or the audit trail. Everything else is open to the SPV as well.
 */
export const MANAGER_ONLY_EXPORTS: readonly ExportKind[] = MANAGER_ONLY_EXPORT_KINDS;
export const isManagerOnlyExport = (kind: ExportKind): boolean =>
  MANAGER_ONLY_EXPORTS.includes(kind);

/** The filters of a download, as the audit log keeps them (who took what, narrowed to what). */
export function filtersOf(query: AnalyticsQuery): {
  regionId: string | null;
  outletId: string | null;
  baId: string | null;
} {
  return {
    regionId: query.regionId ?? null,
    outletId: query.outletId ?? null,
    baId: query.baId ?? null,
  };
}

/** Data that does not depend on the period: the master data and the accounts. */
export const WHOLE_EXPORTS: readonly ExportKind[] = [
  'stok-realtime',
  'klasifikasi',
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
];

/** The kinds that make up "all data" for a role, in the order of the sheets. */
export function allExportKinds(role: UserRole): ExportKind[] {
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
    'scorecard',
    'pemindahan-stok',
    'stok-realtime',
    'klasifikasi',
    'nominal-penjualan',
    'capaian-da',
    'event-promo',
    'event-diskon',
  ];
  return order.filter((kind) => isManagerRole(role) || !isManagerOnlyExport(kind));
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
 * Who made the file, when, and for which period: written on an "Info" sheet so a file that is
 * forwarded or found months later still says where it came from (D119).
 */
export type ExportInfo = {
  generatedAt: Date;
  /** The person's name and role, for example "Ari Sulistianti (Manager)". */
  generatedBy: string;
  /** The period of the daily data; omitted for files that do not depend on one. */
  from?: string;
  to?: string;
};

/** Brand green fill with the dark brand ink on top (white on this green is only 3.1:1). */
const HEADER_FILL = 'FF17A57F';
const HEADER_INK = 'FF04231B';
const BORDER = { style: 'thin', color: { argb: 'FF0B6A50' } } as const;

/** A column of whole numbers reads "1,234"; one with fractions "12.5"; text stays as it is. */
function numberFormat(rows: readonly Cell[][], index: number): string | undefined {
  let numeric = false;
  let whole = true;
  for (const row of rows.slice(0, 500)) {
    const value = row[index];
    if (typeof value !== 'number') continue;
    numeric = true;
    if (!Number.isInteger(value)) whole = false;
  }
  return !numeric ? undefined : whole ? '#,##0' : '#,##0.0';
}

/** The standard data sheet: styled and frozen header, a filter on every column, sized columns. */
async function writeTable(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  name: string,
  table: Table,
) {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1 }],
    properties: { defaultRowHeight: 18 },
  });
  sheet.columns = table.headers.map((header, index) => {
    const widest = Math.max(
      header.length,
      ...table.rows.slice(0, 200).map((r) => String(r[index] ?? '').length),
    );
    const format = numberFormat(table.rows, index);
    return {
      header,
      width: Math.min(48, Math.max(10, widest + 2)),
      ...(format ? { style: { numFmt: format } } : {}),
    };
  });
  const head = sheet.getRow(1);
  head.height = 24;
  head.font = { bold: true, color: { argb: HEADER_INK } };
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: HEADER_INK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = { bottom: BORDER };
  });
  head.commit();
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: Math.max(1, table.headers.length) },
  };
  for (const row of table.rows) sheet.addRow(row.map(safe)).commit();
  await sheet.commit();
}

/** The "Info" sheet: the app, who and when, the period, and what is in the file. */
async function writeInfo(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  info: ExportInfo,
  contents: ReadonlyArray<{ name: string; rows: number }>,
) {
  const x = idExport.info;
  const sheet = workbook.addWorksheet(x.sheet, { properties: { defaultRowHeight: 18 } });
  sheet.columns = [{ width: 24 }, { width: 52 }, { width: 14 }];
  const line = (label: string, value: string, bold = false) => {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    if (bold) row.getCell(2).font = { bold: true, size: 14 };
    row.commit();
  };
  line(x.app, 'Tractivity', true);
  line('', 'Regenesis Retail Productivity Tracker');
  sheet.addRow([]).commit();
  line(x.generatedAt, `${wib(info.generatedAt)} WIB`);
  line(x.generatedBy, info.generatedBy);
  if (info.from && info.to) line(x.period, `${info.from} ${x.until} ${info.to}`);
  line(x.timezone, 'Asia/Jakarta (WIB)');
  line(x.note, x.noteText);
  sheet.addRow([]).commit();
  const head = sheet.addRow([x.contents, x.rows]);
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: HEADER_INK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  });
  head.commit();
  for (const item of contents) {
    const row = sheet.addRow([item.name, item.rows]);
    row.getCell(2).numFmt = '#,##0';
    row.getCell(2).alignment = { horizontal: 'left' };
    row.commit();
  }
  await sheet.commit();
}

/**
 * An Excel file written row by row (ExcelJS streaming writer): each row is compressed and let go as
 * soon as it is added, so a year of sales needs a few megabytes, not the hundreds that a whole
 * in-memory workbook needs (four such downloads at once ran a 384 MB heap out of memory).
 * With `info` the file also gets an Info sheet, after the data of a single table.
 */
export async function toXlsx(table: Table, info?: ExportInfo): Promise<Uint8Array> {
  return toXlsxBook([table], info, 'after');
}

/**
 * One Excel file with a sheet per table (names are cut to 31 characters and made unique). With
 * `info` the Info sheet comes first for the whole workbook (a cover that lists every sheet) and
 * last for a single table (so the data is still the first sheet).
 */
export async function toXlsxBook(
  tables: readonly Table[],
  info?: ExportInfo,
  infoPlace: 'before' | 'after' = 'before',
): Promise<Uint8Array> {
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
  workbook.creator = 'Tractivity';
  workbook.lastModifiedBy = 'Tractivity';
  workbook.created = info?.generatedAt ?? new Date();
  workbook.modified = workbook.created;

  const used = new Set<string>([idExport.info.sheet.toLowerCase()]);
  const named = tables.map((table) => {
    let name = table.name.slice(0, 31);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${table.name.slice(0, 28)} ${n}`;
    used.add(name.toLowerCase());
    return { name, table };
  });
  const contents = named.map(({ name, table }) => ({ name, rows: table.rows.length }));

  if (info && infoPlace === 'before') await writeInfo(workbook, info, contents);
  for (const { name, table } of named) await writeTable(workbook, name, table);
  if (info && infoPlace === 'after') await writeInfo(workbook, info, contents);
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

  if (isManagerOnlyExport(kind) && !isManagerRole(actor.role)) throw new AppError('FORBIDDEN');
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
      const withCustomer = isManagerRole(actor.role);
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
    case 'scorecard':
      return scorecardsTable(db, range, filter);
    case 'pemindahan-stok':
      return movementsTable(db, range, filter);
    case 'stok-realtime':
      return realtimeStockTable(db, new Date());
    case 'klasifikasi':
      return classificationTable(db, new Date());
    case 'nominal-penjualan':
      return salesValueTable(db, range, filter);
    case 'capaian-da':
      return attainmentTable(db, range, filter, new Date());
    case 'event-promo':
      return eventsTable(db, range, filter);
    case 'event-diskon':
      return eventDiscountsTable(db, range, filter);
    default:
      throw new AppError('NOT_FOUND');
  }
}
