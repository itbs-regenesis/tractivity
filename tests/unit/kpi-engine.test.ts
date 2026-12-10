import { describe, expect, it } from 'vitest';
import type { BusinessDate } from '@/domain/dates';
import {
  actualFor,
  combinedScore,
  effectiveTarget,
  evaluateBa,
  type Facts,
  type KpiVersion,
  referenceDate,
  resolveScope,
  statusFor,
  type TargetVersion,
  validOn,
  windowFor,
} from '@/domain/kpi';

const d = (text: string) => text as BusinessDate;
const THRESHOLDS = { redBelow: 70, greenFrom: 100 };

function kpi(over: Partial<KpiVersion> = {}): KpiVersion {
  return {
    id: 'kv1',
    seriesId: 'k1',
    name: 'Unit terjual',
    metric: 'unit_terjual',
    period: 'MONTHLY',
    productId: null,
    productRange: null,
    validFrom: d('2026-01-01'),
    validTo: null,
    ...over,
  };
}

function target(over: Partial<TargetVersion> = {}): TargetVersion {
  return {
    id: 't1',
    seriesId: 'k1',
    scope: 'ALL',
    baId: null,
    outletId: null,
    value: 100,
    weight: 1,
    capPct: 100,
    proportional: false,
    rangeStart: null,
    rangeEnd: null,
    validFrom: d('2026-01-01'),
    validTo: null,
    ...over,
  };
}

/** October 2026: b1 worked 5 and 6 October at o1 (30 units in 8 sales), Monday 12 October at o2. */
const facts: Facts = {
  units: [
    {
      date: d('2026-10-05'),
      baId: 'b1',
      outletId: 'o1',
      productId: 'p1',
      productRange: 'R1',
      qty: 10,
      value: 1000000,
    },
    {
      date: d('2026-10-06'),
      baId: 'b1',
      outletId: 'o1',
      productId: 'p2',
      productRange: 'R2',
      qty: 20,
      value: 3000000,
    },
    {
      date: d('2026-10-12'),
      baId: 'b1',
      outletId: 'o2',
      productId: 'p1',
      productRange: 'R1',
      qty: 4,
      value: 400000,
    },
    {
      date: d('2026-10-05'),
      baId: 'b2',
      outletId: 'o3',
      productId: 'p1',
      productRange: 'R1',
      qty: 99,
      value: 9900000,
    },
  ],
  transactions: [
    { date: d('2026-10-05'), baId: 'b1', outletId: 'o1', transactions: 3 },
    { date: d('2026-10-06'), baId: 'b1', outletId: 'o1', transactions: 5 },
    { date: d('2026-10-12'), baId: 'b1', outletId: 'o2', transactions: 2 },
    { date: d('2026-10-05'), baId: 'b2', outletId: 'o3', transactions: 9 },
  ],
  shifts: [
    { date: d('2026-10-05'), baId: 'b1', outletId: 'o1' },
    { date: d('2026-10-06'), baId: 'b1', outletId: 'o1' },
    { date: d('2026-10-12'), baId: 'b1', outletId: 'o2' },
    { date: d('2026-10-05'), baId: 'b2', outletId: 'o3' },
  ],
  nonWorking: [],
};

const october = { start: d('2026-10-01'), end: d('2026-10-31') };

describe('actualFor: every metric', () => {
  const q = (k: Partial<KpiVersion>, over = {}) =>
    actualFor(facts, { kpi: kpi(k), baId: 'b1', outletId: null, window: october, ...over });

  it('counts units sold for one DA only', () => {
    expect(q({ metric: 'unit_terjual' })).toBe(34);
  });

  it('counts units of one product or one range', () => {
    expect(q({ metric: 'unit_terjual_per_sku', productId: 'p1' })).toBe(14);
    expect(q({ metric: 'unit_terjual_per_sku', productRange: 'R2' })).toBe(20);
    expect(q({ metric: 'unit_terjual_per_sku', productRange: 'NONE' })).toBe(0);
  });

  it('counts transactions (customers)', () => {
    expect(q({ metric: 'jumlah_transaksi' })).toBe(10);
  });

  it('divides units by transactions, and is 0 without transactions', () => {
    expect(q({ metric: 'unit_per_transaksi' })).toBeCloseTo(3.4);
    expect(
      actualFor(facts, {
        kpi: kpi({ metric: 'unit_per_transaksi' }),
        baId: 'nobody',
        outletId: null,
        window: october,
      }),
    ).toBe(0);
  });

  it('counts work days that were opened', () => {
    expect(q({ metric: 'hari_aktif' })).toBe(3);
  });

  it('can be limited to one outlet', () => {
    expect(q({ metric: 'unit_terjual' }, { outletId: 'o1' })).toBe(30);
    expect(q({ metric: 'hari_aktif' }, { outletId: 'o2' })).toBe(1);
  });

  it('only counts days inside the window', () => {
    const week = windowFor('WEEKLY', d('2026-10-07'));
    expect(week).toEqual({ start: d('2026-10-05'), end: d('2026-10-11') });
    expect(q({ metric: 'unit_terjual' }, { window: week })).toBe(30);
    expect(q({ metric: 'unit_terjual' }, { window: windowFor('DAILY', d('2026-10-06')) })).toBe(20);
  });
});

describe('periods', () => {
  it('weeks run Monday to Sunday and months follow the calendar', () => {
    expect(windowFor('WEEKLY', d('2026-10-11'))).toEqual({
      start: d('2026-10-05'),
      end: d('2026-10-11'),
    });
    expect(windowFor('WEEKLY', d('2026-10-12'))).toEqual({
      start: d('2026-10-12'),
      end: d('2026-10-18'),
    });
    expect(windowFor('MONTHLY', d('2026-02-10'))).toEqual({
      start: d('2026-02-01'),
      end: d('2026-02-28'),
    });
    expect(windowFor('MONTHLY', d('2028-02-10'))).toEqual({
      start: d('2028-02-01'),
      end: d('2028-02-29'),
    });
  });

  it('the reference date is the end of the period, but never later than today', () => {
    expect(referenceDate(october, d('2026-10-20'))).toBe('2026-10-20');
    expect(referenceDate(october, d('2026-11-05'))).toBe('2026-10-31');
  });

  it('a version is valid from its start up to, but not including, its end', () => {
    const v = { validFrom: d('2026-10-01'), validTo: d('2026-10-15') };
    expect(validOn(v, d('2026-09-30'))).toBe(false);
    expect(validOn(v, d('2026-10-01'))).toBe(true);
    expect(validOn(v, d('2026-10-14'))).toBe(true);
    expect(validOn(v, d('2026-10-15'))).toBe(false);
    expect(validOn({ validFrom: d('2026-10-01'), validTo: null }, d('2030-01-01'))).toBe(true);
  });
});

describe('statusFor: colours from the settings', () => {
  it('uses red below 70, yellow from 70 below 100, green from 100', () => {
    expect(statusFor(0, THRESHOLDS)).toBe('red');
    expect(statusFor(69.99, THRESHOLDS)).toBe('red');
    expect(statusFor(70, THRESHOLDS)).toBe('yellow');
    expect(statusFor(99.99, THRESHOLDS)).toBe('yellow');
    expect(statusFor(100, THRESHOLDS)).toBe('green');
    expect(statusFor(250, THRESHOLDS)).toBe('green');
  });

  it('follows changed thresholds', () => {
    expect(statusFor(85, { redBelow: 90, greenFrom: 110 })).toBe('red');
    expect(statusFor(100, { redBelow: 90, greenFrom: 110 })).toBe('yellow');
  });
});

describe('evaluateBa: attainment and score', () => {
  const input = {
    baId: 'b1',
    today: d('2026-10-20'),
    period: 'MONTHLY' as const,
    anchor: d('2026-10-20'),
    facts,
    thresholds: THRESHOLDS,
  };

  it('is actual divided by target, with a colour', () => {
    const result = evaluateBa({ ...input, kpis: [kpi()], targets: [target({ value: 40 })] });
    const [item] = result.items;
    expect(item?.actual).toBe(34);
    expect(item?.attainment).toBeCloseTo(0.85);
    expect(item?.status).toBe('yellow');
    expect(result.score).toBeCloseTo(85);
    expect(result.scoreStatus).toBe('yellow');
  });

  it('shows the real percentage above the cap but scores it capped', () => {
    const result = evaluateBa({ ...input, kpis: [kpi()], targets: [target({ value: 17 })] });
    expect(result.items[0]?.attainment).toBeCloseTo(2);
    expect(result.items[0]?.scored).toBe(1);
    expect(result.score).toBeCloseTo(100);
    const higherCap = evaluateBa({
      ...input,
      kpis: [kpi()],
      targets: [target({ value: 17, capPct: 150 })],
    });
    expect(higherCap.score).toBeCloseTo(150);
  });

  it('combines several KPIs as the weighted mean of the capped attainments', () => {
    const kpis = [
      kpi({ id: 'a', seriesId: 'ka', name: 'Unit' }),
      kpi({ id: 'b', seriesId: 'kb', name: 'Transaksi', metric: 'jumlah_transaksi' }),
    ];
    const targets = [
      target({ id: 'ta', seriesId: 'ka', value: 10, weight: 1 }), // 340 percent, capped to 100
      target({ id: 'tb', seriesId: 'kb', value: 20, weight: 3 }), // 50 percent
    ];
    const result = evaluateBa({ ...input, kpis, targets });
    expect(result.score).toBeCloseTo(((1 * 1 + 3 * 0.5) / 4) * 100);
    expect(combinedScore([])).toBeNull();
  });

  it('has no score when no KPI applies', () => {
    const result = evaluateBa({ ...input, kpis: [kpi()], targets: [] });
    expect(result.items).toEqual([]);
    expect(result.score).toBeNull();
    expect(result.scoreStatus).toBeNull();
  });

  it('does not evaluate a period that has not started', () => {
    const result = evaluateBa({
      ...input,
      anchor: d('2026-11-10'),
      kpis: [kpi()],
      targets: [target()],
    });
    expect(result.items).toEqual([]);
  });

  it('only evaluates the period type that was asked for', () => {
    const weekly = kpi({ id: 'w', seriesId: 'kw', period: 'WEEKLY', name: 'Mingguan' });
    const result = evaluateBa({
      ...input,
      kpis: [kpi(), weekly],
      targets: [target(), target({ id: 'tw', seriesId: 'kw', value: 10 })],
    });
    expect(result.items.map((i) => i.kpiName)).toEqual(['Unit terjual']);
    const weeklyResult = evaluateBa({
      ...input,
      period: 'WEEKLY',
      anchor: d('2026-10-07'),
      kpis: [kpi(), weekly],
      targets: [target(), target({ id: 'tw', seriesId: 'kw', value: 10 })],
    });
    expect(weeklyResult.items.map((i) => [i.kpiName, i.actual])).toEqual([['Mingguan', 30]]);
  });
});

describe('scope priority: the most specific target wins', () => {
  const all = target({ id: 'all', scope: 'ALL', value: 100 });
  const outletO1 = target({ id: 'o1', scope: 'OUTLET', outletId: 'o1', value: 50 });
  const ba = target({ id: 'ba', scope: 'BA', baId: 'b1', value: 80 });
  const baOutletO1 = target({
    id: 'bo1',
    scope: 'BA_OUTLET',
    baId: 'b1',
    outletId: 'o1',
    value: 40,
  });
  const baOutletO2 = target({
    id: 'bo2',
    scope: 'BA_OUTLET',
    baId: 'b1',
    outletId: 'o2',
    value: 10,
  });
  const otherBa = target({ id: 'ob', scope: 'BA', baId: 'b2', value: 5 });

  const pick = (targets: TargetVersion[], baId = 'b1') =>
    evaluateBa({
      baId,
      today: d('2026-10-20'),
      period: 'MONTHLY',
      anchor: d('2026-10-20'),
      kpis: [kpi()],
      targets,
      facts,
      thresholds: THRESHOLDS,
    }).items.map((i) => i.targetId);

  it('DA and outlet beats DA beats outlet beats everyone', () => {
    expect(pick([all, outletO1, ba, baOutletO1])).toEqual(['bo1']);
    expect(pick([all, outletO1, ba])).toEqual(['ba']);
    expect(pick([all, outletO1])).toEqual(['o1']);
    expect(pick([all])).toEqual(['all']);
  });

  it('ignores targets that belong to another DA', () => {
    expect(pick([all, otherBa])).toEqual(['all']);
    expect(pick([all, otherBa], 'b2')).toEqual(['ob']);
  });

  it('an outlet target applies only to a DA who worked there in the period', () => {
    const o9 = target({ id: 'o9', scope: 'OUTLET', outletId: 'o9', value: 5 });
    expect(pick([all, o9])).toEqual(['all']);
  });

  it('a DA and outlet target counts that outlet only, one item per outlet', () => {
    const result = evaluateBa({
      baId: 'b1',
      today: d('2026-10-20'),
      period: 'MONTHLY',
      anchor: d('2026-10-20'),
      kpis: [kpi()],
      targets: [baOutletO1, baOutletO2],
      facts,
      thresholds: THRESHOLDS,
    });
    expect(result.items.map((i) => [i.targetId, i.actual])).toEqual([
      ['bo1', 30],
      ['bo2', 4],
    ]);
  });

  it('resolveScope works on any candidate list', () => {
    const windows = { window: october };
    const candidates = [all, ba].map((t) => ({ target: t, ...windows }));
    expect(resolveScope(candidates, 'b1', facts).map((c) => c.target.id)).toEqual(['ba']);
  });
});

describe('versions: a change never rewrites a period that already ended', () => {
  const kpis = [kpi()];
  const v1 = target({ id: 'v1', value: 100, validFrom: d('2026-01-01'), validTo: d('2026-10-15') });
  const v2 = target({ id: 'v2', value: 20, validFrom: d('2026-10-15'), validTo: null });

  const run = (today: string, anchor: string) =>
    evaluateBa({
      baId: 'b1',
      today: d(today),
      period: 'MONTHLY',
      anchor: d(anchor),
      kpis,
      targets: [v1, v2],
      facts,
      thresholds: THRESHOLDS,
    }).items.map((i) => i.targetId);

  it('the running month uses the newest version', () => {
    expect(run('2026-10-20', '2026-10-20')).toEqual(['v2']);
    expect(run('2026-10-15', '2026-10-15')).toEqual(['v2']);
  });

  it('the day before the change still uses the old version', () => {
    expect(run('2026-10-14', '2026-10-14')).toEqual(['v1']);
  });

  it('months that ended before the change keep the old version forever', () => {
    expect(run('2026-11-20', '2026-09-10')).toEqual(['v1']);
    expect(run('2027-03-01', '2026-09-30')).toEqual(['v1']);
  });

  it('the month that contains the change uses the new version once it has ended', () => {
    expect(run('2026-11-05', '2026-10-10')).toEqual(['v2']);
  });

  it('a KPI definition is versioned the same way', () => {
    const oldKpi = kpi({ id: 'old', name: 'Lama', validTo: d('2026-10-15') });
    const newKpi = kpi({ id: 'new', name: 'Baru', validFrom: d('2026-10-15') });
    const names = (today: string, anchor: string) =>
      evaluateBa({
        baId: 'b1',
        today: d(today),
        period: 'MONTHLY',
        anchor: d(anchor),
        kpis: [oldKpi, newKpi],
        targets: [target()],
        facts,
        thresholds: THRESHOLDS,
      }).items.map((i) => i.kpiName);
    expect(names('2026-10-20', '2026-10-20')).toEqual(['Baru']);
    expect(names('2026-11-20', '2026-09-10')).toEqual(['Lama']);
  });

  it('a switched off KPI still shows for periods before it was switched off', () => {
    const off = kpi({ validTo: d('2026-10-10') });
    const items = (today: string, anchor: string) =>
      evaluateBa({
        baId: 'b1',
        today: d(today),
        period: 'MONTHLY',
        anchor: d(anchor),
        kpis: [off],
        targets: [target({ validTo: d('2026-10-10') })],
        facts,
        thresholds: THRESHOLDS,
      }).items.length;
    expect(items('2026-10-20', '2026-10-20')).toBe(0);
    expect(items('2026-10-09', '2026-10-09')).toBe(1);
    expect(items('2026-11-20', '2026-09-20')).toBe(1); // September ended before it was switched off
  });
});

describe('proportional option: days off scale the target', () => {
  it('reduces the target by the share of days off', () => {
    const t = target({ value: 31, proportional: true });
    expect(effectiveTarget(t, 'unit_terjual', october, 3)).toBeCloseTo(28);
    expect(effectiveTarget(t, 'unit_terjual', october, 0)).toBe(31);
  });

  it('is off by default', () => {
    expect(effectiveTarget(target({ value: 31 }), 'unit_terjual', october, 10)).toBe(31);
  });

  it('does not apply to ratios, which a day off does not change', () => {
    const t = target({ value: 3, proportional: true });
    expect(effectiveTarget(t, 'unit_per_transaksi', october, 10)).toBe(3);
  });

  it('leaves nothing to measure when every day is off', () => {
    const t = target({ value: 10, proportional: true });
    expect(effectiveTarget(t, 'unit_terjual', october, 31)).toBeNull();
  });

  it('is applied by evaluateBa using the DA own days off and drops the item from the score', () => {
    const off = Array.from({ length: 31 }, (_, i) => ({
      baId: 'b1',
      date: `2026-10-${String(i + 1).padStart(2, '0')}` as BusinessDate,
    }));
    const base = {
      baId: 'b1',
      today: d('2026-10-20'),
      period: 'MONTHLY' as const,
      anchor: d('2026-10-20'),
      kpis: [kpi()],
      targets: [target({ value: 62, proportional: true })],
      thresholds: THRESHOLDS,
    };
    const some = evaluateBa({
      ...base,
      // no work day on the days off: all of them are subtracted (a day worked anyway is not, see below)
      facts: { ...facts, shifts: [], nonWorking: off.slice(0, 31 - 15) },
    });
    expect(some.items[0]?.target).toBeCloseTo((62 * 15) / 31);
    expect(some.items[0]?.nonWorkingDays).toBe(16);

    const allOff = evaluateBa({ ...base, facts: { ...facts, shifts: [], nonWorking: off } });
    expect(allOff.items[0]?.target).toBeNull();
    expect(allOff.items[0]?.attainment).toBeNull();
    expect(allOff.score).toBeNull();

    const someoneElse = evaluateBa({
      ...base,
      facts: { ...facts, nonWorking: off.map((o) => ({ ...o, baId: 'b2' })) },
    });
    expect(someoneElse.items[0]?.target).toBe(62);
  });

  it('does not subtract a day off on which the DA worked anyway (R7)', () => {
    const offDays = ['2026-10-05', '2026-10-06', '2026-10-07'].map((date) => ({
      baId: 'b1',
      date: date as BusinessDate,
    }));
    const result = evaluateBa({
      baId: 'b1',
      today: d('2026-10-20'),
      period: 'MONTHLY' as const,
      anchor: d('2026-10-20'),
      kpis: [kpi()],
      targets: [target({ value: 62, proportional: true })],
      thresholds: THRESHOLDS,
      facts: {
        ...facts,
        // she worked on the 6th, which is marked as a day off
        shifts: [{ baId: 'b1', outletId: 'o1', date: d('2026-10-06') }],
        nonWorking: offDays,
      },
    });
    expect(result.items[0]?.nonWorkingDays).toBe(2);
    expect(result.items[0]?.target).toBeCloseTo((62 * 29) / 31);
  });
});

describe('range periods', () => {
  const rangeKpi = kpi({ id: 'r', seriesId: 'kr', name: 'Kampanye', period: 'RANGE' });
  const rangeTarget = target({
    id: 'tr',
    seriesId: 'kr',
    value: 25,
    rangeStart: d('2026-10-05'),
    rangeEnd: d('2026-10-12'),
  });
  const upTo = (last: string): Facts => ({
    units: facts.units.filter((f) => f.date <= last),
    transactions: facts.transactions.filter((f) => f.date <= last),
    shifts: facts.shifts.filter((f) => f.date <= last),
    nonWorking: [],
  });
  const run = (today: string, anchor: string) =>
    evaluateBa({
      baId: 'b1',
      today: d(today),
      period: 'RANGE',
      anchor: d(anchor),
      kpis: [rangeKpi],
      targets: [rangeTarget],
      facts: upTo(today),
      thresholds: THRESHOLDS,
    });

  it('measures the whole range, while today is inside it', () => {
    const result = run('2026-10-08', '2026-10-08');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.window).toEqual({ start: d('2026-10-05'), end: d('2026-10-12') });
    expect(result.items[0]?.actual).toBe(30); // 5 and 6 October; 12 October is still ahead
  });

  it('includes the last day once it has happened', () => {
    expect(run('2026-10-20', '2026-10-12').items[0]?.actual).toBe(34);
  });

  it('is not shown for a day outside the range', () => {
    expect(run('2026-10-20', '2026-10-20').items).toEqual([]);
    expect(run('2026-10-03', '2026-10-03').items).toEqual([]);
  });
});
