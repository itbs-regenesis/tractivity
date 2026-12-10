/**
 * The figures of one DA over a period (D174): totals, days, products, stores and the sales log. Pure:
 * the server reads the rows, this adds them up. A voided sale stays in the log and counts nowhere.
 */
import { addDays, type BusinessDate, weekStartOf } from './dates';

export type SaleLineRow = {
  saleId: string;
  businessDate: string;
  /** ISO instant of the sale (server time). */
  serverTime: string;
  outletId: string;
  outletName: string;
  productId: string;
  productName: string;
  qty: number;
  /** List price in force on the business date, or null when the product never had one. */
  priceIdr: number | null;
  voided: boolean;
};

export type WorkDayRow = { businessDate: string; outletId: string; outletName: string };

export type DaFigures = {
  totals: {
    valueIdr: number;
    units: number;
    transactions: number;
    activeDays: number;
    valuePerTransaction: number | null;
  };
  daily: Array<{ date: string; valueIdr: number; units: number; transactions: number }>;
  products: Array<{ productId: string; name: string; units: number; valueIdr: number }>;
  stores: Array<{
    outletId: string;
    name: string;
    activeDays: number;
    units: number;
    transactions: number;
    valueIdr: number;
  }>;
  log: Array<{
    saleId: string;
    businessDate: string;
    serverTime: string;
    outletName: string;
    items: Array<{ name: string; qty: number; valueIdr: number }>;
    units: number;
    valueIdr: number;
    voided: boolean;
  }>;
  /** Units sold of a product that has no price: they add nothing to the value. */
  unpricedUnits: number;
};

const lineValue = (row: SaleLineRow) => row.qty * (row.priceIdr ?? 0);

export function summarizeDa(
  lines: readonly SaleLineRow[],
  workDays: readonly WorkDayRow[],
): DaFigures {
  const totals = { valueIdr: 0, units: 0 };
  const days = new Map<string, { valueIdr: number; units: number; sales: Set<string> }>();
  const products = new Map<string, DaFigures['products'][number]>();
  const stores = new Map<
    string,
    { name: string; units: number; valueIdr: number; sales: Set<string>; days: Set<string> }
  >();
  const log = new Map<string, DaFigures['log'][number]>();
  let unpricedUnits = 0;

  const store = (outletId: string, name: string) => {
    let entry = stores.get(outletId);
    if (!entry) {
      entry = { name, units: 0, valueIdr: 0, sales: new Set(), days: new Set() };
      stores.set(outletId, entry);
    }
    return entry;
  };

  for (const day of workDays) store(day.outletId, day.outletName).days.add(day.businessDate);

  for (const line of lines) {
    const value = lineValue(line);
    let sale = log.get(line.saleId);
    if (!sale) {
      sale = {
        saleId: line.saleId,
        businessDate: line.businessDate,
        serverTime: line.serverTime,
        outletName: line.outletName,
        items: [],
        units: 0,
        valueIdr: 0,
        voided: line.voided,
      };
      log.set(line.saleId, sale);
    }
    sale.items.push({ name: line.productName, qty: line.qty, valueIdr: value });
    sale.units += line.qty;
    sale.valueIdr += value;
    if (line.voided) continue;

    if (line.priceIdr === null) unpricedUnits += line.qty;
    totals.units += line.qty;
    totals.valueIdr += value;

    const day = days.get(line.businessDate) ?? { valueIdr: 0, units: 0, sales: new Set() };
    day.valueIdr += value;
    day.units += line.qty;
    day.sales.add(line.saleId);
    days.set(line.businessDate, day);

    const product = products.get(line.productId) ?? {
      productId: line.productId,
      name: line.productName,
      units: 0,
      valueIdr: 0,
    };
    product.units += line.qty;
    product.valueIdr += value;
    products.set(line.productId, product);

    const at = store(line.outletId, line.outletName);
    at.units += line.qty;
    at.valueIdr += value;
    at.sales.add(line.saleId);
  }

  const transactions = [...log.values()].filter((s) => !s.voided).length;
  const activeDays = new Set(workDays.map((d) => d.businessDate)).size;
  return {
    totals: {
      ...totals,
      transactions,
      activeDays,
      valuePerTransaction: transactions === 0 ? null : Math.round(totals.valueIdr / transactions),
    },
    daily: [...days.entries()]
      .map(([date, d]) => ({
        date,
        valueIdr: d.valueIdr,
        units: d.units,
        transactions: d.sales.size,
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    products: [...products.values()].sort(
      (a, b) => b.units - a.units || b.valueIdr - a.valueIdr || a.name.localeCompare(b.name),
    ),
    stores: [...stores.entries()]
      .map(([outletId, s]) => ({
        outletId,
        name: s.name,
        activeDays: s.days.size,
        units: s.units,
        transactions: s.sales.size,
        valueIdr: s.valueIdr,
      }))
      .sort((a, b) => b.valueIdr - a.valueIdr || b.units - a.units || a.name.localeCompare(b.name)),
    log: [...log.values()].sort((a, b) => b.serverTime.localeCompare(a.serverTime)),
    unpricedUnits,
  };
}

export type WeekFigures = {
  /** First and last day of the week that fall inside the period. */
  from: BusinessDate;
  to: BusinessDate;
  valueIdr: number;
  units: number;
  transactions: number;
};

/**
 * The days of a period added up per week (Monday to Sunday). Every week the period touches is
 * listed, also one without a sale, so a quiet week is seen as a gap and not skipped.
 */
export function weeksOf(
  daily: DaFigures['daily'],
  from: BusinessDate,
  to: BusinessDate,
): WeekFigures[] {
  const weeks: WeekFigures[] = [];
  for (let monday = weekStartOf(from); monday <= to; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    const week: WeekFigures = {
      from: monday < from ? from : monday,
      to: sunday > to ? to : sunday,
      valueIdr: 0,
      units: 0,
      transactions: 0,
    };
    for (const day of daily) {
      if (day.date < week.from || day.date > week.to) continue;
      week.valueIdr += day.valueIdr;
      week.units += day.units;
      week.transactions += day.transactions;
    }
    weeks.push(week);
  }
  return weeks;
}
