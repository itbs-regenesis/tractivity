/**
 * The KPI engine: pure functions from versioned definitions and day level facts to attainment and
 * the combined score. No I/O. Everything the server and the tests need is exported from here.
 */
import type { BusinessDate } from '../dates';
import type { KpiMetric, KpiPeriod, TargetScope } from '../enums';
import { contains, overlaps, referenceDate, validOn, windowDays, windowFor } from './periods';
import type {
  DateWindow,
  Facts,
  KpiVersion,
  StatusColor,
  TargetVersion,
  Thresholds,
} from './types';

const EPS = 1e-9;

/** Metrics that are ratios: scaling them by days off would make no sense. */
const RATIO_METRICS: ReadonlySet<KpiMetric> = new Set(['unit_per_transaksi']);

export type ActualQuery = {
  kpi: Pick<KpiVersion, 'metric' | 'productId' | 'productRange'>;
  baId: string;
  /** Count only this outlet. Null counts every outlet the DA worked at. */
  outletId: string | null;
  window: DateWindow;
};

/** The measured value of a KPI metric for one DA over a window. */
export function actualFor(facts: Facts, query: ActualQuery): number {
  const { kpi, baId, outletId, window } = query;
  const inScope = (f: { baId: string; outletId: string; date: BusinessDate }) =>
    f.baId === baId && (outletId === null || f.outletId === outletId) && contains(window, f.date);

  const unitsWhere = (matches: (f: Facts['units'][number]) => boolean) =>
    facts.units.reduce((sum, f) => (inScope(f) && matches(f) ? sum + f.qty : sum), 0);
  const transactions = () =>
    facts.transactions.reduce((sum, f) => (inScope(f) ? sum + f.transactions : sum), 0);

  switch (kpi.metric) {
    case 'unit_terjual':
      return unitsWhere(() => true);
    case 'unit_terjual_per_sku':
      return unitsWhere((f) =>
        kpi.productId !== null
          ? f.productId === kpi.productId
          : f.productRange === kpi.productRange,
      );
    case 'jumlah_transaksi':
      return transactions();
    case 'unit_per_transaksi': {
      const count = transactions();
      return count === 0 ? 0 : unitsWhere(() => true) / count;
    }
    case 'nominal_transaksi':
      return facts.units.reduce((sum, f) => (inScope(f) ? sum + f.value : sum), 0);
    case 'hari_aktif':
      return new Set(facts.shifts.filter(inScope).map((f) => f.date)).size;
  }
}

/** Status colour from a percentage of the target. */
export function statusFor(pct: number, thresholds: Thresholds): StatusColor {
  if (pct < thresholds.redBelow - EPS) return 'red';
  if (pct < thresholds.greenFrom - EPS) return 'yellow';
  return 'green';
}

/**
 * The target after the optional proportional rule: scaled by the share of the window's days the
 * DA was expected to work. Returns null when no day is left (nothing to measure).
 */
export function effectiveTarget(
  target: Pick<TargetVersion, 'value' | 'proportional'>,
  metric: KpiMetric,
  window: DateWindow,
  nonWorkingDays: number,
): number | null {
  if (!target.proportional || RATIO_METRICS.has(metric)) return target.value;
  const days = windowDays(window);
  const workable = days - Math.min(days, nonWorkingDays);
  if (workable <= 0) return null;
  return (target.value * workable) / days;
}

type Candidate = { kpi: KpiVersion; target: TargetVersion; window: DateWindow };

function workedAt(facts: Facts, baId: string, outletId: string, window: DateWindow): boolean {
  return facts.shifts.some(
    (s) => s.baId === baId && s.outletId === outletId && contains(window, s.date),
  );
}

type Scoped = {
  target: Pick<TargetVersion, 'scope' | 'baId' | 'outletId'>;
  window: DateWindow;
};

/**
 * The most specific tier that has a target for this DA wins as a whole: DA and outlet, then DA,
 * then outlet (only outlets the DA worked at in the window), then everyone.
 */
export function resolveScope<T extends Scoped>(candidates: T[], baId: string, facts: Facts): T[] {
  const tier = (scope: TargetScope, extra: (c: T) => boolean = () => true) =>
    candidates.filter((c) => c.target.scope === scope && extra(c));

  const baOutlet = tier('BA_OUTLET', (c) => c.target.baId === baId);
  if (baOutlet.length > 0) return baOutlet;
  const ba = tier('BA', (c) => c.target.baId === baId);
  if (ba.length > 0) return ba;
  const outlet = tier(
    'OUTLET',
    (c) => c.target.outletId !== null && workedAt(facts, baId, c.target.outletId, c.window),
  );
  if (outlet.length > 0) return outlet;
  return tier('ALL');
}

export type EvalItem = {
  seriesId: string;
  kpiId: string;
  kpiName: string;
  metric: KpiMetric;
  period: KpiPeriod;
  targetId: string;
  scope: TargetScope;
  /** Set when the item measures one outlet only (BA_OUTLET and OUTLET targets). */
  outletId: string | null;
  window: DateWindow;
  actual: number;
  /** The target as entered. */
  baseTarget: number;
  /** The target after the proportional rule. Null when no working day is left. */
  target: number | null;
  /** Fraction of the target reached, uncapped (1 = 100 percent). Null when not applicable. */
  attainment: number | null;
  /** Attainment as used by the score: capped at capPct. */
  scored: number | null;
  weight: number;
  capPct: number;
  nonWorkingDays: number;
  status: StatusColor | null;
};

export type EvalResult = {
  period: KpiPeriod;
  items: EvalItem[];
  /** Combined score in percent (0 up to the highest cap). Null when no KPI applies. */
  score: number | null;
  scoreStatus: StatusColor | null;
};

export type EvalInput = {
  baId: string;
  today: BusinessDate;
  period: KpiPeriod;
  /** A date inside the day, week or month to evaluate. For RANGE it is the start of the filter. */
  anchor: BusinessDate;
  /** RANGE only: evaluate targets whose range overlaps this window. Defaults to the anchor day. */
  rangeFilter?: DateWindow;
  kpis: KpiVersion[];
  targets: TargetVersion[];
  /** Facts for this DA (other DA' rows are ignored). */
  facts: Facts;
  thresholds: Thresholds;
};

function buildCandidates(input: EvalInput): Candidate[] {
  const { period, anchor, today, kpis, targets } = input;
  const candidates: Candidate[] = [];
  const seriesIds = [...new Set(kpis.map((k) => k.seriesId))];

  for (const seriesId of seriesIds) {
    const versions = kpis.filter((k) => k.seriesId === seriesId);
    const seriesTargets = targets.filter((t) => t.seriesId === seriesId);

    if (period === 'RANGE') {
      const filter = input.rangeFilter ?? { start: anchor, end: anchor };
      for (const target of seriesTargets) {
        if (target.rangeStart === null || target.rangeEnd === null) continue;
        const window = { start: target.rangeStart, end: target.rangeEnd };
        if (!overlaps(window, filter) || window.start > today) continue;
        const ref = referenceDate(window, today);
        if (!validOn(target, ref)) continue;
        const kpi = versions.find((v) => v.period === 'RANGE' && validOn(v, ref));
        if (kpi) candidates.push({ kpi, target, window });
      }
      continue;
    }

    const window = windowFor(period, anchor);
    if (window.start > today) continue; // a period that has not started has nothing to measure
    const ref = referenceDate(window, today);
    const kpi = versions.find((v) => v.period === period && validOn(v, ref));
    if (!kpi) continue;
    for (const target of seriesTargets) {
      if (target.rangeStart === null && validOn(target, ref)) {
        candidates.push({ kpi, target, window });
      }
    }
  }
  return candidates;
}

/**
 * Evaluates every KPI of one period type for one DA. The version of a KPI and of a target is the
 * one in force on `min(end of the period, today)`; the most specific target tier wins; the
 * combined score is the weighted mean of the capped attainments.
 */
export function evaluateBa(input: EvalInput): EvalResult {
  const { baId, facts, thresholds } = input;
  const bySeries = new Map<string, Candidate[]>();
  for (const candidate of buildCandidates(input)) {
    const list = bySeries.get(candidate.kpi.seriesId) ?? [];
    list.push(candidate);
    bySeries.set(candidate.kpi.seriesId, list);
  }
  const chosen: Candidate[] = [];
  for (const list of bySeries.values()) chosen.push(...resolveScope(list, baId, facts));

  const items: EvalItem[] = chosen.map(({ kpi, target, window }) => {
    const outletId =
      target.scope === 'BA_OUTLET' || target.scope === 'OUTLET' ? target.outletId : null;
    const actual = actualFor(facts, { kpi, baId, outletId, window });
    // a day off on which the DA worked anyway counts as a work day: the work is in the figures and
    // the target is not reduced for it
    const workedDates = new Set(
      facts.shifts.filter((s) => s.baId === baId && contains(window, s.date)).map((s) => s.date),
    );
    const off = facts.nonWorking.filter(
      (n) => n.baId === baId && contains(window, n.date) && !workedDates.has(n.date),
    ).length;
    const effective = effectiveTarget(target, kpi.metric, window, off);
    const attainment = effective === null ? null : actual / effective;
    return {
      seriesId: kpi.seriesId,
      kpiId: kpi.id,
      kpiName: kpi.name,
      metric: kpi.metric,
      period: kpi.period,
      targetId: target.id,
      scope: target.scope,
      outletId,
      window,
      actual,
      baseTarget: target.value,
      target: effective,
      attainment,
      scored: attainment === null ? null : Math.min(attainment, target.capPct / 100),
      weight: target.weight,
      capPct: target.capPct,
      nonWorkingDays: off,
      status: attainment === null ? null : statusFor(attainment * 100, thresholds),
    };
  });
  items.sort((a, b) => a.kpiName.localeCompare(b.kpiName) || a.targetId.localeCompare(b.targetId));

  const score = combinedScore(items);
  return {
    period: input.period,
    items,
    score,
    scoreStatus: score === null ? null : statusFor(score, thresholds),
  };
}

/** Sum(weight x capped attainment) / sum(weight), in percent, over the items that apply. */
export function combinedScore(
  items: ReadonlyArray<Pick<EvalItem, 'scored' | 'weight'>>,
): number | null {
  let weighted = 0;
  let weights = 0;
  for (const item of items) {
    if (item.scored === null) continue;
    weighted += item.weight * item.scored;
    weights += item.weight;
  }
  return weights === 0 ? null : (weighted / weights) * 100;
}
