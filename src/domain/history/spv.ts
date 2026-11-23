/**
 * Plans the import of the supervisor (SPV) store visit history (launch of 2026-11-23). Pure, like
 * da.ts: a grid in, a plan and one outcome per source row out.
 *
 * Every visit becomes a scorecard (the six yes or no checks, notes, traffic estimates
 * and the competitor sales bands) and, when the SPV counted stock, a store stock visit. The form
 * stored photos as Google Drive links. The scorecard needs real files, so the links are carried in
 * the note fields and the scorecard has no photos. The store tier becomes a manual store variable.
 */
import {
  bracketLabel,
  columnIndex,
  columnsMatching,
  type HistoryGrid,
  lookupName,
  type NameMap,
  normalizeName,
  readNumber,
  readText,
  wallDate,
  wallToInstant,
} from './common';
import type { SkuQty } from './da';

export const HISTORY_TIER_VARIABLE = {
  key: 'tier_toko',
  label: 'Tier toko (data history)',
  choices: ['Tier AA', 'Tier A', 'Tier B'],
} as const;

const SALES_BANDS: Record<string, string> = {
  '<10jt': '<10 jt',
  '10jt<': '<10 jt',
  '10-15jt': '10-15 jt',
  '15-25jt': '15-25 jt',
  '25-40jt': '25-40 jt',
  '>40jt': '>40 jt',
  '40jt>': '>40 jt',
};
const COMPETITOR_NAMES: Record<string, string> = {
  lrp: 'LRP',
  bioderma: 'BIODERMA',
  cethapil: 'CETAPHIL',
  cetaphil: 'CETAPHIL',
  labore: 'LABORE',
  erha: 'ERHA',
};
const NOTE_LIMIT = 1000;

export type SpvFlag =
  | 'SEL_AMBIGU'
  | 'JAWABAN_TIDAK_DIKENAL'
  | 'TRAFFIC_TIDAK_TERBACA'
  | 'RENTANG_SALES_TIDAK_DIKENAL'
  | 'TIER_TIDAK_DIKENAL'
  | 'CATATAN_DIPOTONG'
  | 'TANPA_STOK'
  | 'PRODUK_TIDAK_DIPETAKAN_ADA_ISI';

export type SpvOutcome = {
  sourceRow: number;
  store: string;
  outcome: 'DIIMPOR' | 'DILEWATI';
  reason: string | null;
  flags: SpvFlag[];
  outletName: string | null;
};

export type SpvVisitPlan = {
  sourceRow: number;
  /** Real instant the form was submitted. */
  capturedAt: Date;
  businessDate: string;
  outletName: string;
  /** Answers keyed like DEFAULT_SCORECARD_FIELDS. Photo questions are absent (no files exist). */
  answers: Record<string, string | number | Record<string, string>>;
  stock: SkuQty[];
  tier: string | null;
  flags: SpvFlag[];
};

export type SpvPlan = {
  visits: SpvVisitPlan[];
  outcomes: SpvOutcome[];
  emptyRows: number;
};

type Maps = { outlets: NameMap; products: NameMap };

const YES_NO_QUESTIONS: [RegExp, string][] = [
  [/^planogram apakah/, 'planogram_sesuai'],
  [/^header apakah/, 'header_logo'],
  [/^hero product/, 'hero_eye_level'],
  [/^price tag/, 'price_tag'],
  [/^tester tersedia/, 'tester_tersedia'],
  [/^stock lengkap/, 'stok_lengkap'],
];

function yesNo(cell: unknown): 'YA' | 'TIDAK' | null {
  const text = normalizeName(cell);
  if (text === 'ya') return 'YA';
  if (text === 'tidak') return 'TIDAK';
  return null;
}

/** A note with the photo links of the form appended, cut to the limit of the scorecard field. */
function noteWithLinks(note: string, label: string, links: string): { text: string; cut: boolean } {
  const parts: string[] = [];
  if (note !== '') parts.push(note);
  if (links !== '') parts.push(`Tautan ${label} (data history): ${links}`);
  const joined = parts.join('\n');
  if (joined.length <= NOTE_LIMIT) return { text: joined, cut: false };
  return { text: `${joined.slice(0, NOTE_LIMIT - 3)}...`, cut: true };
}

export function planSpvHistory(grid: HistoryGrid, maps: Maps): SpvPlan {
  const header = grid[0] ?? [];
  const col = {
    timestamp: columnIndex(header, /^timestamp$/),
    store: columnIndex(header, /^lokasi store/),
    photoPlano: columnIndex(header, /^foto planogram/),
    notePlano: columnIndex(header, /^catatan perihal planogram/),
    promo: columnIndex(header, /^apakah ada promosi/),
    photoPromo: columnIndex(header, /^foto promosi/),
    notePromo: columnIndex(header, /^catatan perihal foto promosi/),
    weekday: columnIndex(header, /^estimasi traffic store area derma di weekday/),
    weekend: columnIndex(
      header,
      /^estimasi traffic store area derma di weeend|^estimasi traffic store area derma di weekend/,
    ),
    tier: columnIndex(header, /^klasifikasi store/),
  };
  const yesNoCols = YES_NO_QUESTIONS.map(([pattern, key]) => ({
    key,
    at: columnIndex(header, pattern),
  }));
  const stockCols = columnsMatching(header, /^stok barang per hari ini kunjungan/).map((at) => {
    const label = bracketLabel(header[at]);
    const decision = lookupName(maps.products, label);
    return { at, label, sku: decision && 'target' in decision ? decision.target : null };
  });
  const salesCols = columnsMatching(header, /^data sales bulanan/).map((at) => ({
    at,
    brand: COMPETITOR_NAMES[normalizeName(bracketLabel(header[at]))] ?? null,
  }));

  const visits: SpvVisitPlan[] = [];
  const outcomes: SpvOutcome[] = [];
  let emptyRows = 0;

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const sourceRow = r + 1;
    const store = readText(row[col.store]);
    if (store === '') {
      emptyRows++;
      continue;
    }
    const flags: SpvFlag[] = [];
    const skip = (reason: string, outletName: string | null = null) =>
      outcomes.push({ sourceRow, store, outcome: 'DILEWATI', reason, flags, outletName });

    const stamp = row[col.timestamp];
    if (!(stamp instanceof Date)) {
      skip('Stempel waktu tidak terbaca');
      continue;
    }
    const decision = lookupName(maps.outlets, store);
    if (!decision || 'skip' in decision) {
      skip(decision && 'skip' in decision ? `Toko: ${decision.reason}` : 'Toko tidak dipetakan');
      continue;
    }

    const answers: SpvVisitPlan['answers'] = {};
    for (const q of yesNoCols) {
      const value = yesNo(row[q.at]);
      if (value) answers[q.key] = value;
      else if (readText(row[q.at]) !== '') flags.push('JAWABAN_TIDAK_DIKENAL');
    }
    const promo = yesNo(row[col.promo]);
    if (promo) answers.ada_promosi = promo;
    else if (readText(row[col.promo]) !== '') flags.push('JAWABAN_TIDAK_DIKENAL');

    const plano = noteWithLinks(
      readText(row[col.notePlano]),
      'foto planogram',
      readText(row[col.photoPlano]),
    );
    const promoNote = noteWithLinks(
      readText(row[col.notePromo]),
      'foto promosi',
      readText(row[col.photoPromo]),
    );
    if (plano.text !== '') answers.catatan_planogram = plano.text;
    if (promoNote.text !== '') answers.catatan_promosi = promoNote.text;
    if (plano.cut || promoNote.cut) flags.push('CATATAN_DIPOTONG');

    for (const [key, at] of [
      ['traffic_weekday', col.weekday],
      ['traffic_weekend', col.weekend],
    ] as const) {
      const cell = readNumber(row[at]);
      if (cell.kind === 'number') answers[key] = cell.value;
      else if (cell.kind !== 'blank') flags.push('TRAFFIC_TIDAK_TERBACA');
    }

    const matrix: Record<string, string> = {};
    for (const sales of salesCols) {
      const text = readText(row[sales.at]);
      if (text === '' || sales.brand === null) continue;
      const band = SALES_BANDS[text.toLowerCase().replace(/\s+/g, '')];
      if (band) matrix[sales.brand] = band;
      else flags.push('RENTANG_SALES_TIDAK_DIKENAL');
    }
    if (Object.keys(matrix).length > 0) answers.sales_kompetitor = matrix;

    const tierText = readText(row[col.tier]);
    const tier =
      HISTORY_TIER_VARIABLE.choices.find((c) => normalizeName(c) === normalizeName(tierText)) ??
      null;
    if (tierText !== '' && tier === null) flags.push('TIER_TIDAK_DIKENAL');

    const stock: SkuQty[] = [];
    let ambiguous = false;
    for (const product of stockCols) {
      const cell = readNumber(row[product.at]);
      if (product.sku === null) {
        if (
          cell.kind === 'number' &&
          cell.value > 0 &&
          !flags.includes('PRODUK_TIDAK_DIPETAKAN_ADA_ISI')
        ) {
          flags.push('PRODUK_TIDAK_DIPETAKAN_ADA_ISI');
        }
        continue;
      }
      if (cell.kind === 'number') stock.push({ sku: product.sku, qty: cell.value });
      else if (cell.kind === 'ambiguous' || cell.kind === 'text') ambiguous = true;
    }
    if (ambiguous) flags.push('SEL_AMBIGU');
    if (stock.length === 0) flags.push('TANPA_STOK');

    visits.push({
      sourceRow,
      capturedAt: wallToInstant(stamp),
      businessDate: wallDate(stamp),
      outletName: decision.target,
      answers,
      stock,
      tier,
      flags,
    });
    outcomes.push({
      sourceRow,
      store,
      outcome: 'DIIMPOR',
      reason: null,
      flags,
      outletName: decision.target,
    });
  }

  return { visits, outcomes, emptyRows };
}
