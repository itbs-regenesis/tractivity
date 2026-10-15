import { PassThrough, Readable } from 'node:stream';
import { sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import {
  addDays,
  type BusinessDate,
  businessDateOf,
  startOfBusinessDate,
  type YearMonth,
  yearMonthOf,
} from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { id as t } from '@/lib/i18n/id';
import type { Db } from '../db/client';
import { promoPerformance } from './analytics';
import { listTargets } from './targets';

export type ExportKind = 'sales' | 'ledger' | 'targets' | 'promotions';
export type ExportFormat = 'csv' | 'xlsx';
export type ExportParams = {
  kind: ExportKind;
  format: ExportFormat;
  from?: string | undefined;
  to?: string | undefined;
  month?: string | undefined;
  outletId?: string | undefined;
};

type Cell = string | number | null;
type Source = { headers: string[]; batches: AsyncGenerator<Cell[][]> };

const BATCH = 2_000;
const text = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);
const n = (value: unknown): number => Number(value ?? 0);
const none = sql``;

function period(params: ExportParams, now: Date): { from: BusinessDate; to: BusinessDate } {
  const to = (params.to ?? businessDateOf(now)) as BusinessDate;
  const from = (params.from ?? addDays(to, -29)) as BusinessDate;
  if (from > to)
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'from', message: 'after_to' }] });
  return { from, to };
}

async function* salesBatches(
  db: Db,
  p: { from: BusinessDate; to: BusinessDate; outletId?: string | undefined },
) {
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const rows: Array<Record<string, unknown>> = await db.execute<Record<string, unknown>>(sql`
      select l.id::text as line_id, o.receipt_no, o.business_date::text as business_date,
             o.occurred_at, ot.code as outlet_code, ot.name as outlet_name, u.full_name as ba,
             o.status, l.sku_code_snapshot, l.product_name_snapshot, l.qty, l.unit_price,
             l.line_subtotal, l.line_discount, l.basket_discount_alloc, l.line_total, l.is_gift,
             (select string_agg(x->>'name', '; ') from jsonb_array_elements(l.applied_promotions) x) as promos
      from sales_order_lines l
      join sales_orders o on o.id = l.order_id
      join outlets ot on ot.id = o.outlet_id
      join users u on u.id = o.created_by
      where o.business_date >= ${p.from}::date and o.business_date <= ${p.to}::date
        ${p.outletId ? sql`and o.outlet_id = ${p.outletId}::uuid` : none}
        and l.id > ${after}::uuid
      order by l.id limit ${BATCH}`);
    if (rows.length === 0) return;
    after = text(rows[rows.length - 1]?.line_id);
    yield rows.map((r) => [
      text(r.receipt_no),
      text(r.business_date),
      new Date(text(r.occurred_at)).toISOString(),
      text(r.outlet_code),
      text(r.outlet_name),
      text(r.ba),
      text(r.status),
      text(r.sku_code_snapshot),
      text(r.product_name_snapshot),
      n(r.qty),
      n(r.unit_price),
      n(r.line_subtotal),
      n(r.line_discount),
      n(r.basket_discount_alloc),
      n(r.line_total),
      r.is_gift ? 'ya' : 'tidak',
      text(r.promos),
    ]);
    if (rows.length < BATCH) return;
  }
}

async function* ledgerBatches(
  db: Db,
  p: { from: BusinessDate; to: BusinessDate; outletId?: string | undefined },
) {
  const start = startOfBusinessDate(p.from).toISOString();
  const end = startOfBusinessDate(addDays(p.to, 1)).toISOString();
  let after: { at: string; id: string } | null = null;
  for (;;) {
    const rows: Array<Record<string, unknown>> = await db.execute<Record<string, unknown>>(sql`
      select m.id::text as id, m.created_at, ot.code as outlet_code, p.sku_code, p.name, m.type,
             m.qty_delta, m.ref_type, m.ref_id::text as ref_id, m.reason, u.full_name as by_name
      from stock_movements m
      join outlets ot on ot.id = m.outlet_id
      join products p on p.id = m.product_id
      join users u on u.id = m.created_by
      where m.created_at >= ${start}::timestamptz and m.created_at < ${end}::timestamptz
        ${p.outletId ? sql`and m.outlet_id = ${p.outletId}::uuid` : none}
        ${after ? sql`and (m.created_at, m.id::text) > (${after.at}::timestamptz, ${after.id})` : none}
      order by m.created_at, m.id::text limit ${BATCH}`);
    if (rows.length === 0) return;
    const last = rows[rows.length - 1];
    after = { at: new Date(text(last?.created_at)).toISOString(), id: text(last?.id) };
    yield rows.map((r) => [
      new Date(text(r.created_at)).toISOString(),
      text(r.outlet_code),
      text(r.sku_code),
      text(r.name),
      text(r.type),
      n(r.qty_delta),
      text(r.ref_type),
      text(r.ref_id),
      text(r.reason),
      text(r.by_name),
    ]);
    if (rows.length < BATCH) return;
  }
}

async function* once(rows: Cell[][]): AsyncGenerator<Cell[][]> {
  yield rows;
}

async function source(
  db: Db,
  params: ExportParams,
  now: Date,
): Promise<{ source: Source; name: string }> {
  const h = t.exports.headers;
  if (params.kind === 'sales') {
    const p = { ...period(params, now), outletId: params.outletId };
    return {
      name: `penjualan-${p.from}-${p.to}`,
      source: { headers: [...h.sales], batches: salesBatches(db, p) },
    };
  }
  if (params.kind === 'ledger') {
    const p = { ...period(params, now), outletId: params.outletId };
    return {
      name: `buku-stok-${p.from}-${p.to}`,
      source: { headers: [...h.ledger], batches: ledgerBatches(db, p) },
    };
  }
  if (params.kind === 'targets') {
    const month = (params.month ?? yearMonthOf(now)) as YearMonth;
    const rows = await listTargets(db, month, now);
    return {
      name: `target-${month}`,
      source: {
        headers: [...h.targets],
        batches: once(
          rows.map((r) => [
            r.username,
            r.fullName,
            month,
            r.set ? 'ya' : 'tidak',
            r.revenue.target,
            r.revenue.achieved,
            r.revenue.gross,
            r.revenue.pace.attainmentBps,
            r.revenue.pace.projectedBps,
            r.revenue.pace.status,
            r.revenue.pace.requiredPerDay,
            r.qty.target,
            r.qty.achieved,
            r.orders,
          ]),
        ),
      },
    };
  }
  const p = { ...period(params, now), outletId: params.outletId };
  const perf = await promoPerformance(db, p);
  return {
    name: `promo-${p.from}-${p.to}`,
    source: {
      headers: [...h.promotions],
      batches: once(
        perf.rows.map((r) => [
          r.name,
          r.type,
          r.status,
          r.uses,
          r.discountGiven,
          r.revenueOfOrders,
          r.promotedUnits,
          r.previousPromotedUnits,
        ]),
      ),
    },
  };
}

export function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // quote when needed, and defuse formulas a spreadsheet would run (a leading = + - @)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * A streamed export: rows are read from the database in batches and written as they arrive, so
 * memory stays flat for any number of rows (edge case 16). CSV opens in Excel with a BOM.
 */
export async function buildExport(
  db: Db,
  params: ExportParams,
  now: Date,
): Promise<{ filename: string; contentType: string; stream: ReadableStream<Uint8Array> }> {
  const { source: src, name } = await source(db, params, now);

  if (params.format === 'csv') {
    const encoder = new TextEncoder();
    const iterator = src.batches[Symbol.asyncIterator]();
    let started = false;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!started) {
          started = true;
          controller.enqueue(encoder.encode(`﻿${src.headers.map(csvCell).join(',')}\r\n`));
          return;
        }
        const next = await iterator.next();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(
          encoder.encode(next.value.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('')),
        );
      },
      async cancel() {
        await iterator.return?.(undefined);
      },
    });
    return { filename: `${name}.csv`, contentType: 'text/csv; charset=utf-8', stream };
  }

  const pass = new PassThrough();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: pass,
    useStyles: false,
    useSharedStrings: false,
  });
  void (async () => {
    try {
      const sheet = workbook.addWorksheet(name.slice(0, 31));
      sheet.addRow(src.headers).commit();
      for await (const batch of src.batches) {
        for (const row of batch) sheet.addRow(row).commit();
      }
      sheet.commit();
      await workbook.commit();
    } catch (error) {
      pass.destroy(error instanceof Error ? error : new Error(String(error)));
    }
  })();
  return {
    filename: `${name}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    stream: Readable.toWeb(pass) as unknown as ReadableStream<Uint8Array>,
  };
}
