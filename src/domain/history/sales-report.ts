/**
 * The DA sales report workbooks ("REPORT PENJUALAN URIAGE by DA", sheet RAW, and the sheet DATA of the
 * December 2026 file): one line per DA, store,
 * date and product with the quantity sold (Revision 9, D168). It becomes the same plan as the Google
 * Form history, so the same tested importer writes it: one closed work day per DA and date at the
 * store of the line, and one sale holding every product of that day. Pure: no database, no I/O.
 *
 * What the workbook does not have, the plan does not invent: no stock count (opening and closing stay
 * empty, so the stock pages and the stock anomalies ignore these days), no traffic, no shift, no
 * customer. By default no price is written: the value of a sale comes from the list price in the app
 * (D172), and the sales value column is only read so the report can compare both. With `filePrices`
 * each sold line keeps its price per unit, SALES divided by QTY (D180).
 * Only lines of the chosen month are read; lines of other months are counted and reported.
 */
import {
  type HistoryCell,
  type HistoryGrid,
  instantAt,
  lookupName,
  type NameMap,
  normalizeName,
  readNumber,
  readText,
} from './common';
import type { DaOutcome, DaPlan, DaShiftPlan, SoldLine } from './da';

export type SalesReportMaps = { bas: NameMap; outlets: NameMap; products: NameMap };

export type SalesReportOptions = {
  /** "2026-10": only lines dated in this month are read. */
  month: string;
  /** Wall clock times given to each imported day (Asia/Jakarta). */
  opensAt?: string;
  closesAt?: string;
  saleAt?: string;
  /** Keep the price per unit the file states on each sold line (D180). */
  filePrices?: boolean;
};

export type SalesReportPlan = DaPlan & {
  /** Lines dated in another month (not read). */
  otherMonths: number;
  /** Units of the chosen month that will be written. */
  units: number;
  /** Rupiah the file itself states for the lines read, per "username|date". For the report only. */
  fileValueIdr: Record<string, number>;
};

const HEADERS = {
  ba: /^(name salesman|nama da)$/,
  outlet: /^outlet$/,
  date: /^date$/,
  product: /^name product$/,
  qty: /^qty$/,
} as const;

/** A Date cell as the business date it names. Excel stores the date at midnight; read it as written. */
function dateOf(cell: HistoryCell): string | null {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  const text = readText(cell);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function fileValueOf(cell: HistoryCell | undefined): number {
  const value = readNumber(cell ?? null);
  return value.kind === 'number' ? value.value : 0;
}

export function planSalesReport(
  grid: HistoryGrid,
  maps: SalesReportMaps,
  options: SalesReportOptions,
): SalesReportPlan {
  const header = (grid[0] ?? []).map((cell) => normalizeName(cell));
  const col = Object.fromEntries(
    Object.entries(HEADERS).map(([key, pattern]) => [
      key,
      header.findIndex((h) => pattern.test(h)),
    ]),
  ) as Record<keyof typeof HEADERS, number>;
  const valueAt = header.indexOf('sales');
  const missing = Object.entries(col)
    .filter(([, at]) => at < 0)
    .map(([key]) => key);
  if (missing.length > 0) {
    throw new Error(
      `sales report: the first row must name the columns NAME SALESMAN, OUTLET, DATE, NAME PRODUCT, QTY, NAME SALESMAN also as NAMA DA (missing: ${missing.join(', ')})`,
    );
  }

  const outcomes: DaOutcome[] = [];
  const unmapped = new Map<string, { rows: number; reason: string }>();
  let otherMonths = 0;
  let emptyRows = 0;
  type Line = {
    sourceRow: number;
    date: string;
    ba: string;
    outlet: string;
    sku: string;
    qty: number;
    fileValue: number;
    unitPriceIdr?: number;
  };
  const lines: Line[] = [];

  const readLine = (row: HistoryCell[], sourceRow: number) => {
    const daName = readText(row[col.ba]);
    if (daName === '') {
      emptyRows++;
      return;
    }
    const skip = (reason: string, extra: Partial<DaOutcome> = {}) =>
      outcomes.push({
        sourceRow,
        daName,
        outcome: 'DILEWATI',
        reason,
        flags: [],
        businessDate: extra.businessDate ?? null,
        baUsername: extra.baUsername ?? null,
        outletName: extra.outletName ?? null,
      });
    const date = dateOf(row[col.date]);
    if (!date) return skip('Tanggal tidak terbaca');
    if (!date.startsWith(options.month)) {
      otherMonths++;
      return;
    }
    const ba = lookupName(maps.bas, daName);
    if (!ba || 'skip' in ba) return skip(`DA tidak dipetakan: ${daName}`, { businessDate: date });
    const storeText = readText(row[col.outlet]);
    const outlet = lookupName(maps.outlets, storeText);
    if (!outlet || 'skip' in outlet) {
      return skip(
        outlet && 'skip' in outlet
          ? `Toko: ${outlet.reason} (${storeText})`
          : `Toko tidak dipetakan: ${storeText}`,
        { businessDate: date, baUsername: ba.target },
      );
    }
    const productText = readText(row[col.product]);
    const product = lookupName(maps.products, productText);
    if (!product || 'skip' in product) {
      const known = unmapped.get(productText) ?? {
        rows: 0,
        reason: product && 'skip' in product ? product.reason : 'Produk tidak dipetakan',
      };
      known.rows++;
      unmapped.set(productText, known);
      return skip(`Produk tidak dipetakan: ${productText}`, {
        businessDate: date,
        baUsername: ba.target,
        outletName: outlet.target,
      });
    }
    const qty = readNumber(row[col.qty]);
    if (qty.kind !== 'number' || !Number.isInteger(qty.value) || qty.value < 1 || qty.value > 50) {
      return skip(`Jumlah tidak wajar: ${readText(row[col.qty])}`, {
        businessDate: date,
        baUsername: ba.target,
        outletName: outlet.target,
      });
    }
    const fileValue = fileValueOf(row[valueAt]);
    const unitPrice = fileValue / qty.value;
    // a price that cannot be read exactly stops the import: nothing is guessed
    if (options.filePrices && !(unitPrice > 0 && Number.isInteger(unitPrice))) {
      throw new Error(
        `sales report: row ${sourceRow} has no whole price per unit (SALES divided by QTY)`,
      );
    }
    lines.push({
      sourceRow,
      date,
      ba: ba.target,
      outlet: outlet.target,
      sku: product.target,
      qty: qty.value,
      fileValue,
      ...(options.filePrices ? { unitPriceIdr: unitPrice } : {}),
    });
  };
  grid.slice(1).forEach((row, index) => {
    readLine(row, index + 2);
  });

  // one work day per DA and date; two stores on the same day for one DA cannot both be true
  const days = new Map<string, Line[]>();
  for (const line of lines) {
    const key = `${line.ba}|${line.date}`;
    const list = days.get(key) ?? [];
    list.push(line);
    days.set(key, list);
  }
  const shifts: DaShiftPlan[] = [];
  const opens = options.opensAt ?? '10:00';
  const closes = options.closesAt ?? '22:00';
  const sells = options.saleAt ?? '15:00';
  const storeDay = new Map<string, string>();
  const fileValueIdr: Record<string, number> = {};
  for (const [key, list] of [...days.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const first = list[0] as Line;
    const stores = [...new Set(list.map((l) => l.outlet))];
    const record = (outcome: DaOutcome['outcome'], reason: string | null) => {
      for (const line of list) {
        outcomes.push({
          sourceRow: line.sourceRow,
          daName: line.ba,
          outcome,
          reason,
          flags: [],
          businessDate: line.date,
          baUsername: line.ba,
          outletName: line.outlet,
        });
      }
    };
    if (stores.length > 1) {
      record('KONFLIK', `Satu DA di dua toko pada hari yang sama: ${stores.join(', ')}`);
      continue;
    }
    const takenBy = storeDay.get(`${first.outlet}|${first.date}`);
    if (takenBy && takenBy !== first.ba) {
      record('KONFLIK', `Toko itu sudah dipegang ${takenBy} pada hari yang sama`);
      continue;
    }
    storeDay.set(`${first.outlet}|${first.date}`, first.ba);
    fileValueIdr[key] = list.reduce((n, l) => n + l.fileValue, 0);
    // one sold line per product and price
    const sold = new Map<string, SoldLine>();
    for (const { sku, qty, unitPriceIdr } of list) {
      const key = `${sku}|${unitPriceIdr ?? ''}`;
      const known = sold.get(key);
      if (known) known.qty += qty;
      else sold.set(key, { sku, qty, ...(unitPriceIdr ? { unitPriceIdr } : {}) });
    }
    const closedAt = instantAt(first.date, closes);
    shifts.push({
      sourceRow: Math.min(...list.map((l) => l.sourceRow)),
      // the key of the work day in the importer: one per DA and date
      submittedAt: closedAt,
      businessDate: first.date,
      baUsername: first.ba,
      outletName: first.outlet,
      workShift: null,
      openedAt: instantAt(first.date, opens),
      closedAt,
      saleAt: instantAt(first.date, sells),
      sold: [...sold.values()],
      opening: [],
      closing: [],
      traffic: null,
      stockOutNote: null,
      competitorActivity: null,
      competitorTags: [],
      late: false,
      reportedTransactions: null,
      flags: [],
    });
    record('DIIMPOR', null);
  }

  outcomes.sort((a, b) => a.sourceRow - b.sourceRow);
  return {
    shifts,
    offDays: [],
    outcomes,
    emptyRows,
    unmappedProducts: [...unmapped.entries()].map(([name, v]) => ({
      name,
      rowsWithValue: v.rows,
      reason: v.reason,
    })),
    otherMonths,
    units: shifts.reduce((n, s) => n + s.sold.reduce((m, l) => m + l.qty, 0), 0),
    fileValueIdr,
  };
}
