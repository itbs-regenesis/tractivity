/**
 * Plans the import of the Derma Advisor (DA) daily report history (launch of 2026-11-23).
 * Pure: it reads a grid of cells and the three mapping tables and returns what would be written,
 * plus one outcome per source row so the owner can check every decision. Nothing here touches a
 * database. See docs/launch/DATA_HISTORY_TEMUAN.md for the findings behind each rule.
 *
 * Rules in short: a Masuk row becomes one closed shift with one sale (all units of the day), the
 * closing stock the DA typed, an opening stock derived as closing plus sold, and one traffic
 * report. An OFF row becomes a non working day. Nothing is invented: a number that cannot be read
 * with certainty is dropped and flagged.
 */

import type { WorkShiftKey } from '../enums';
import { HISTORY_TRAFFIC_NOTE_PREFIX } from '../field';
import {
  bracketLabel,
  columnIndex,
  columnsMatching,
  dateWindow,
  type HistoryGrid,
  instantAt,
  inWindow,
  lookupName,
  type NameMap,
  normalizeName,
  readNumber,
  readText,
  swapDayMonth,
  wallDate,
  wallToInstant,
} from './common';

export const DA_SHIFT_WINDOWS: Record<WorkShiftKey, { start: string; end: string }> = {
  PAGI: { start: '08:00', end: '17:00' },
  MIDDLE: { start: '11:00', end: '20:00' },
  SIANG: { start: '14:00', end: '22:00' },
};
const FALLBACK_WINDOW = { start: '09:00', end: '18:00' };

export type DaFlag =
  | 'TANGGAL_DITUKAR'
  | 'TANGGAL_TIDAK_WAJAR'
  | 'TANGGAL_KOSONG'
  | 'TERLAMBAT_DIISI'
  | 'LIBUR_TAPI_ADA_TOKO'
  | 'STOK_TIDAK_DAPAT_DIPASTIKAN'
  | 'SEL_AMBIGU'
  | 'TRANSAKSI_LEBIH_BANYAK_DARI_UNIT'
  | 'TRAFFIC_TIDAK_LENGKAP'
  | 'PRODUK_TIDAK_DIPETAKAN_ADA_ISI'
  | 'SHIFT_KOSONG'
  | 'TABRAKAN_TOKO';

export type DaOutcomeKind = 'DIIMPOR' | 'LIBUR' | 'DILEWATI' | 'DIGANTIKAN' | 'KONFLIK';

export type DaOutcome = {
  sourceRow: number;
  daName: string;
  outcome: DaOutcomeKind;
  reason: string | null;
  flags: DaFlag[];
  businessDate: string | null;
  baUsername: string | null;
  outletName: string | null;
};

export type SkuQty = { sku: string; qty: number };

/** A sold product of a day. A price only when the source file's own price must count (D180). */
export type SoldLine = SkuQty & { unitPriceIdr?: number };

export type DaTrafficPlan = {
  visitors: number;
  approached: number;
  /** The form has no such question. Zero is the only value the table accepts that claims nothing. */
  browsing: 0;
  note: string | null;
};

export type DaShiftPlan = {
  sourceRow: number;
  /** Real instant the form was submitted. */
  submittedAt: Date;
  businessDate: string;
  baUsername: string;
  outletName: string;
  workShift: WorkShiftKey | null;
  openedAt: Date;
  closedAt: Date;
  /** Midpoint of the shift window: the instant given to the day's sale. */
  saleAt: Date;
  sold: SoldLine[];
  opening: SkuQty[];
  closing: SkuQty[];
  traffic: DaTrafficPlan | null;
  stockOutNote: string | null;
  competitorActivity: string | null;
  competitorTags: string[];
  late: boolean;
  reportedTransactions: number | null;
  flags: DaFlag[];
};

export type DaOffPlan = {
  sourceRow: number;
  businessDate: string;
  baUsername: string;
  reason: string;
};

export type DaPlan = {
  shifts: DaShiftPlan[];
  offDays: DaOffPlan[];
  outcomes: DaOutcome[];
  emptyRows: number;
  /** Source products the mapping skipped, with the number of rows that had a value for them. */
  unmappedProducts: { name: string; rowsWithValue: number; reason: string }[];
};

type Maps = { outlets: NameMap; bas: NameMap; products: NameMap };

const BRAND_WORDS: [RegExp, string][] = [
  [/\b(lrp|la roche[- ]?posay)\b/, 'LRP'],
  [/\bbioderma\b/, 'BIODERMA'],
  [/\b(cetaphil|cethaphil|cethapil|cetapil)\b/, 'CETAPHIL'],
  [/\blabore\b/, 'LABORE'],
  [/\berha\b/, 'ERHA'],
];
const TYPE_WORDS: [RegExp, string][] = [
  [/\bgwp\b/, 'GWP'],
  [/\bpromo\b/, 'PROMO'],
  [/\bdiskon\b/, 'DISKON'],
];

/** BRAND:TYPE only when the text names exactly one known brand and exactly one known activity. */
export function competitorTagsOf(text: string): string[] {
  const lower = normalizeName(text);
  const brands = BRAND_WORDS.filter(([re]) => re.test(lower)).map(([, name]) => name);
  const types = TYPE_WORDS.filter(([re]) => re.test(lower)).map(([, name]) => name);
  return brands.length === 1 && types.length === 1 ? [`${brands[0]}:${types[0]}`] : [];
}

function workShiftOf(text: string): WorkShiftKey | null {
  const lower = normalizeName(text);
  if (lower.startsWith('pagi')) return 'PAGI';
  if (lower.startsWith('middle')) return 'MIDDLE';
  if (lower.startsWith('siang')) return 'SIANG';
  return null;
}

/**
 * The business date of a report. The date the DA typed wins when it lies within 14 days before to
 * 1 day after the day the form was submitted. A typed date outside that window with day and month
 * swapped inside it is taken as swapped ("2026-06-11" for 11 June typed in the US order).
 */
export function resolveWorkDate(
  submitted: string,
  typed: string | null,
): { date: string; flags: DaFlag[] } {
  if (typed === null) return { date: submitted, flags: ['TANGGAL_KOSONG'] };
  const window = dateWindow(submitted, 14, 1);
  if (inWindow(typed, window)) return { date: typed, flags: [] };
  const swapped = swapDayMonth(typed);
  if (swapped !== null && inWindow(swapped, window)) {
    return { date: swapped, flags: ['TANGGAL_DITUKAR'] };
  }
  return { date: submitted, flags: ['TANGGAL_TIDAK_WAJAR'] };
}

export type DaPlanOptions = {
  /** Source rows (sheet row numbers) the owner decided not to import. */
  excludeRows?: ReadonlySet<number> | undefined;
};

export function planDaHistory(grid: HistoryGrid, maps: Maps, options: DaPlanOptions = {}): DaPlan {
  const header = grid[0] ?? [];
  const col = {
    timestamp: columnIndex(header, /^timestamp$/),
    name: columnIndex(header, /^nama da/),
    attendance: columnIndex(header, /^absen kerja/),
    store: columnIndex(header, /^lokasi store/),
    traffic: columnIndex(header, /^jumlah traffic/),
    approached: columnIndex(header, /dekati/),
    transactions: columnIndex(header, /^jumlah pelanggan transaksi/),
    stockOut: columnIndex(header, /^sudah berapa lama stock kosong/),
    competitor: columnIndex(header, /^kompetitor activity/),
    shift: columnIndex(header, /^jadwal shift/),
    reason: columnIndex(header, /^alasan tidak hadir/),
    date: columnIndex(header, /^tanggal hari ini/),
  };
  const soldCols = columnsMatching(header, /^list produk terjual/);
  const stockCols = columnsMatching(header, /^stok barang per closing/);
  if (soldCols.length === 0 || soldCols.length !== stockCols.length) {
    throw new Error('History file: product columns for sold and closing stock do not pair up');
  }
  const products = soldCols.map((soldAt) => {
    const label = bracketLabel(header[soldAt]);
    const stockAt = stockCols.find(
      (s) => normalizeName(bracketLabel(header[s])) === normalizeName(label),
    );
    if (stockAt === undefined)
      throw new Error(`History file: no closing stock column for ${label}`);
    const decision = lookupName(maps.products, label);
    return {
      label,
      soldAt,
      stockAt,
      sku: decision && 'target' in decision ? decision.target : null,
      skipReason:
        decision === null
          ? 'Tidak ada di berkas pemetaan produk'
          : 'skip' in decision
            ? decision.reason
            : '',
    };
  });

  const outcomes: DaOutcome[] = [];
  const candidates: DaShiftPlan[] = [];
  const offs: DaOffPlan[] = [];
  const unmapped = new Map<string, { rows: number; reason: string }>();
  let emptyRows = 0;

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const sourceRow = r + 1;
    const daName = readText(row[col.name]);
    if (daName === '') {
      emptyRows++;
      continue;
    }
    const outcome = (
      kind: DaOutcomeKind,
      reason: string | null,
      flags: DaFlag[],
      extra: Partial<Pick<DaOutcome, 'businessDate' | 'baUsername' | 'outletName'>> = {},
    ) =>
      outcomes.push({
        sourceRow,
        daName,
        outcome: kind,
        reason,
        flags,
        businessDate: extra.businessDate ?? null,
        baUsername: extra.baUsername ?? null,
        outletName: extra.outletName ?? null,
      });

    if (options.excludeRows?.has(sourceRow)) {
      outcome('DILEWATI', 'Dikecualikan atas keputusan pemilik', []);
      continue;
    }
    const stamp = row[col.timestamp];
    if (!(stamp instanceof Date)) {
      outcome('DILEWATI', 'Stempel waktu tidak terbaca', []);
      continue;
    }
    const submittedDate = wallDate(stamp);
    const typedCell = row[col.date];
    const typed = typedCell instanceof Date ? wallDate(typedCell) : null;
    const resolved = resolveWorkDate(submittedDate, typed);
    const flags: DaFlag[] = [...resolved.flags];
    const date = resolved.date;

    const baDecision = lookupName(maps.bas, daName);
    if (!baDecision || 'skip' in baDecision) {
      outcome('DILEWATI', `DA tidak dipetakan: ${daName}`, flags, { businessDate: date });
      continue;
    }
    const baUsername = baDecision.target;

    const attendance = normalizeName(row[col.attendance]);
    const storeText = readText(row[col.store]);

    if (attendance.startsWith('off')) {
      const reasonText = readText(row[col.reason]);
      if (storeText !== '') flags.push('LIBUR_TAPI_ADA_TOKO');
      offs.push({
        sourceRow,
        businessDate: date,
        baUsername,
        reason: reasonText === '' ? 'Libur' : reasonText.slice(0, 200),
      });
      outcome('LIBUR', null, flags, { businessDate: date, baUsername });
      continue;
    }
    if (!attendance.startsWith('masuk')) {
      outcome('DILEWATI', `Absensi tidak dikenal: ${readText(row[col.attendance])}`, flags, {
        businessDate: date,
        baUsername,
      });
      continue;
    }

    const outletDecision = lookupName(maps.outlets, storeText);
    if (!outletDecision || 'skip' in outletDecision) {
      outcome(
        'DILEWATI',
        outletDecision && 'skip' in outletDecision
          ? `Toko: ${outletDecision.reason} (${storeText})`
          : `Toko tidak dipetakan: ${storeText}`,
        flags,
        { businessDate: date, baUsername },
      );
      continue;
    }
    const outletName = outletDecision.target;

    const shiftText = readText(row[col.shift]);
    const workShift = workShiftOf(shiftText);
    if (workShift === null) flags.push('SHIFT_KOSONG');
    const window = workShift ? DA_SHIFT_WINDOWS[workShift] : FALLBACK_WINDOW;
    const openedAt = instantAt(date, window.start);
    const closedAt = instantAt(date, window.end);
    const saleAt = new Date((openedAt.getTime() + closedAt.getTime()) / 2);

    // Products: sold and closing stock
    const sold: SkuQty[] = [];
    const closingKnown: SkuQty[] = [];
    let anyClosingPositive = false;
    let unitsSold = 0;
    let ambiguous = false;
    for (const product of products) {
      const soldCell = readNumber(row[product.soldAt]);
      const stockCell = readNumber(row[product.stockAt]);
      if (product.sku === null) {
        const has =
          (soldCell.kind === 'number' && soldCell.value > 0) ||
          (stockCell.kind === 'number' && stockCell.value > 0);
        if (has) {
          const seen = unmapped.get(product.label) ?? { rows: 0, reason: product.skipReason };
          seen.rows++;
          unmapped.set(product.label, seen);
          if (!flags.includes('PRODUK_TIDAK_DIPETAKAN_ADA_ISI')) {
            flags.push('PRODUK_TIDAK_DIPETAKAN_ADA_ISI');
          }
        }
        continue;
      }
      if (soldCell.kind === 'ambiguous' || soldCell.kind === 'text') {
        ambiguous = true;
        continue;
      }
      const qty = soldCell.kind === 'number' ? soldCell.value : 0;
      if (stockCell.kind === 'ambiguous' || stockCell.kind === 'text') {
        ambiguous = true;
        if (qty > 0) sold.push({ sku: product.sku, qty });
        unitsSold += qty;
        continue;
      }
      if (qty > 0) sold.push({ sku: product.sku, qty });
      unitsSold += qty;
      if (stockCell.kind === 'number') {
        closingKnown.push({ sku: product.sku, qty: stockCell.value });
        if (stockCell.value > 0) anyClosingPositive = true;
      }
    }
    if (ambiguous) flags.push('SEL_AMBIGU');

    let closing: SkuQty[] = [];
    let opening: SkuQty[] = [];
    if (anyClosingPositive) {
      closing = closingKnown;
      const soldBySku = new Map(sold.map((s) => [s.sku, s.qty]));
      opening = closingKnown.map((c) => ({ sku: c.sku, qty: c.qty + (soldBySku.get(c.sku) ?? 0) }));
    } else {
      flags.push('STOK_TIDAK_DAPAT_DIPASTIKAN');
    }

    // Reported transactions against units: the transaction count cannot be rebuilt
    const txCell = readNumber(row[col.transactions]);
    const reportedTransactions = txCell.kind === 'number' ? txCell.value : null;
    if (reportedTransactions !== null && reportedTransactions > unitsSold) {
      flags.push('TRANSAKSI_LEBIH_BANYAK_DARI_UNIT');
    }

    // Traffic: both counts must be real numbers, otherwise no report is written
    const visitors = readNumber(row[col.traffic]);
    const approached = readNumber(row[col.approached]);
    let traffic: DaTrafficPlan | null = null;
    if (visitors.kind === 'number' && approached.kind === 'number') {
      const noteParts: string[] = [HISTORY_TRAFFIC_NOTE_PREFIX];
      if (reportedTransactions !== null) {
        noteParts.push(`transaksi dilaporkan DA ${reportedTransactions}`);
      }
      traffic = {
        visitors: visitors.value,
        approached: approached.value,
        browsing: 0,
        note: noteParts.join(', '),
      };
    } else {
      flags.push('TRAFFIC_TIDAK_LENGKAP');
    }

    const competitorText = readText(row[col.competitor]);
    const stockOutText = readText(row[col.stockOut]);
    const late = submittedDate > date;
    if (late) flags.push('TERLAMBAT_DIISI');

    candidates.push({
      sourceRow,
      submittedAt: wallToInstant(stamp),
      businessDate: date,
      baUsername,
      outletName,
      workShift,
      openedAt,
      closedAt,
      saleAt,
      sold,
      opening,
      closing,
      traffic,
      stockOutNote: stockOutText === '' ? null : stockOutText.slice(0, 500),
      competitorActivity: competitorText === '' ? null : competitorText.slice(0, 1000),
      competitorTags: competitorTagsOf(competitorText),
      late,
      reportedTransactions,
      flags,
    });
  }

  // Collisions: one shift per DA and day and one per outlet and day. The latest submission wins.
  const keep = new Map<string, DaShiftPlan>();
  const dropped: { plan: DaShiftPlan; reason: string; flag?: DaFlag }[] = [];
  const later = (a: DaShiftPlan, b: DaShiftPlan) => (a.submittedAt >= b.submittedAt ? a : b);
  for (const plan of candidates) {
    const key = `${plan.baUsername}|${plan.businessDate}`;
    const existing = keep.get(key);
    if (!existing) {
      keep.set(key, plan);
      continue;
    }
    const winner = later(existing, plan);
    const loser = winner === existing ? plan : existing;
    keep.set(key, winner);
    dropped.push({ plan: loser, reason: 'DA dan tanggal sama, laporan yang lebih baru dipakai' });
  }
  const byOutlet = new Map<string, DaShiftPlan>();
  for (const plan of keep.values()) {
    const key = `${plan.outletName}|${plan.businessDate}`;
    const existing = byOutlet.get(key);
    if (!existing) {
      byOutlet.set(key, plan);
      continue;
    }
    const winner = later(existing, plan);
    const loser = winner === existing ? plan : existing;
    byOutlet.set(key, winner);
    dropped.push({
      plan: loser,
      reason: 'Toko dan tanggal sama, laporan yang lebih baru dipakai',
      flag: 'TABRAKAN_TOKO',
    });
  }
  const finalShifts = [...byOutlet.values()].sort(
    (a, b) => a.businessDate.localeCompare(b.businessDate) || a.sourceRow - b.sourceRow,
  );
  const shiftKeys = new Set(finalShifts.map((s) => `${s.baUsername}|${s.businessDate}`));

  for (const loser of dropped) {
    outcomes.push({
      sourceRow: loser.plan.sourceRow,
      daName: loser.plan.baUsername,
      outcome: 'DIGANTIKAN',
      reason: loser.reason,
      flags: loser.flag ? [...loser.plan.flags, loser.flag] : loser.plan.flags,
      businessDate: loser.plan.businessDate,
      baUsername: loser.plan.baUsername,
      outletName: loser.plan.outletName,
    });
  }
  for (const plan of finalShifts) {
    outcomes.push({
      sourceRow: plan.sourceRow,
      daName: plan.baUsername,
      outcome: 'DIIMPOR',
      reason: null,
      flags: plan.flags,
      businessDate: plan.businessDate,
      baUsername: plan.baUsername,
      outletName: plan.outletName,
    });
  }

  // OFF rows: one per DA and day, and never on a day the DA also worked
  const offKeep = new Map<string, DaOffPlan>();
  for (const off of offs) {
    const key = `${off.baUsername}|${off.businessDate}`;
    const outcomeRow = outcomes.find((o) => o.sourceRow === off.sourceRow && o.outcome === 'LIBUR');
    if (shiftKeys.has(key)) {
      if (outcomeRow) {
        outcomeRow.outcome = 'KONFLIK';
        outcomeRow.reason = 'Ada laporan masuk kerja pada hari yang sama, laporan masuk dipakai';
      }
      continue;
    }
    if (offKeep.has(key)) {
      if (outcomeRow) {
        outcomeRow.outcome = 'DIGANTIKAN';
        outcomeRow.reason = 'Libur ganda pada hari yang sama';
      }
      continue;
    }
    offKeep.set(key, off);
  }

  outcomes.sort((a, b) => a.sourceRow - b.sourceRow);
  return {
    shifts: finalShifts,
    offDays: [...offKeep.values()].sort(
      (a, b) => a.businessDate.localeCompare(b.businessDate) || a.sourceRow - b.sourceRow,
    ),
    outcomes,
    emptyRows,
    unmappedProducts: [...unmapped.entries()].map(([name, v]) => ({
      name,
      rowsWithValue: v.rows,
      reason: v.reason,
    })),
  };
}
