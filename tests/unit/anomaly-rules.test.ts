import { describe, expect, it } from 'vitest';
import {
  type AnomalyThresholds,
  addedStock,
  burstFinding,
  claimExceedsFinding,
  densestBurst,
  findShiftAnomalies,
  lateSyncFinding,
  offHoursFinding,
  outlierFindings,
  type ShiftInput,
  type ShiftSale,
  standardDeviation,
  stockAddedFinding,
  unclosedFinding,
} from '@/domain/anomaly/rules';
import type { BusinessDate, YearMonth } from '@/domain/dates';

const T: AnomalyThresholds = {
  lateSyncMinutes: 30,
  burstCount: 5,
  burstWindowSeconds: 60,
  hoursStart: '08:00',
  hoursEnd: '22:00',
  outlierSd: 2.5,
};

// A clock time on 6 October 2026 in Jakarta (UTC+7), as an instant.
const at = (clock: string) => {
  const [h = 0, m = 0, sec = 0] = clock.split(':').map(Number);
  return new Date(Date.UTC(2026, 9, 6, h - 7, m, sec));
};

function sale(
  id: string,
  time: Date,
  items: Array<[string, number]>,
  over: Partial<ShiftSale> = {},
): ShiftSale {
  return {
    id,
    occurredAt: time,
    serverTime: time,
    clientTime: null,
    items: items.map(([productId, qty]) => ({ productId, qty })),
    ...over,
  };
}

function shift(over: Partial<ShiftInput> = {}): ShiftInput {
  return {
    shiftId: 's1',
    baId: 'b1',
    outletId: 'o1',
    businessDate: '2026-10-06' as BusinessDate,
    status: 'CLOSED',
    opening: new Map([
      ['p1', 6],
      ['p2', 6],
    ]),
    closing: new Map([
      ['p1', 4],
      ['p2', 6],
    ]),
    sales: [],
    outletOpensAt: null,
    outletClosesAt: null,
    ...over,
  };
}

describe('stock added (closing above opening)', () => {
  it('flags every product whose closing count is above its opening count', () => {
    const s = shift({
      closing: new Map([
        ['p1', 9],
        ['p2', 6],
      ]),
    });
    expect(addedStock(s)).toEqual([{ productId: 'p1', added: 3 }]);
    expect(stockAddedFinding(s)?.kind).toBe('STOK_BERTAMBAH');
    expect(stockAddedFinding(s)?.dedupeKey).toBe('STOK_BERTAMBAH:s1');
  });

  it('does not read a product counted only at the end as added stock (a partly counted day)', () => {
    const s = shift({
      opening: new Map([['p2', 6]]),
      closing: new Map([
        ['p1', 9],
        ['p2', 6],
      ]),
    });
    expect(addedStock(s)).toEqual([]);
    expect(stockAddedFinding(s)).toBeNull();
  });

  it('is quiet when stock only went down or stayed', () => {
    expect(stockAddedFinding(shift())).toBeNull();
  });

  it('cannot judge a day that is not closed yet', () => {
    expect(stockAddedFinding(shift({ closing: null, status: 'OPEN' }))).toBeNull();
  });
});

describe('claim above the stock difference', () => {
  it('flags a claim larger than opening minus closing', () => {
    const s = shift({ sales: [sale('a', at('10:00'), [['p1', 5]])] }); // stock dropped by 2
    const f = claimExceedsFinding(s);
    expect(f?.kind).toBe('KLAIM_MELEBIHI_SELISIH');
    expect(f?.detail).toEqual({ products: [{ productId: 'p1', claimed: 5, drop: 2 }] });
  });

  it('accepts a claim equal to or below the drop', () => {
    expect(claimExceedsFinding(shift({ sales: [sale('a', at('10:00'), [['p1', 2]])] }))).toBeNull();
    expect(claimExceedsFinding(shift({ sales: [sale('a', at('10:00'), [['p1', 1]])] }))).toBeNull();
  });

  it('sums the claims of several sales', () => {
    const s = shift({
      sales: [sale('a', at('10:00'), [['p1', 2]]), sale('b', at('11:00'), [['p1', 1]])],
    });
    expect(claimExceedsFinding(s)?.detail).toEqual({
      products: [{ productId: 'p1', claimed: 3, drop: 2 }],
    });
  });

  it('skips products where stock grew, because a restock explains the difference', () => {
    const s = shift({
      closing: new Map([
        ['p1', 9],
        ['p2', 6],
      ]),
      sales: [sale('a', at('10:00'), [['p1', 5]])],
    });
    expect(claimExceedsFinding(s)).toBeNull();
  });

  // R14 changed this rule: it used to read a product with no count as a count of zero, which made a
  // day that counted only some of the 31 products look like a claim above the stock difference.
  it('does not check a product that was not counted (belum dihitung is not zero)', () => {
    const s = shift({ sales: [sale('a', at('10:00'), [['p3', 1]])] });
    expect(claimExceedsFinding(s)).toBeNull();
  });

  it('does not check a product that has only one of the two counts', () => {
    const onlyClosing = shift({
      opening: new Map([['p2', 6]]),
      closing: new Map([
        ['p1', 4],
        ['p2', 6],
      ]),
      sales: [sale('a', at('10:00'), [['p1', 5]])],
    });
    expect(claimExceedsFinding(onlyClosing)).toBeNull();
    const onlyOpening = shift({
      opening: new Map([
        ['p1', 6],
        ['p2', 6],
      ]),
      closing: new Map([['p2', 6]]),
      sales: [sale('a', at('10:00'), [['p1', 5]])],
    });
    expect(claimExceedsFinding(onlyOpening)).toBeNull();
  });

  it('still checks the products that were counted at both ends of a partly counted day', () => {
    const s = shift({
      opening: new Map([['p1', 6]]),
      closing: new Map([['p1', 4]]),
      sales: [sale('a', at('10:00'), [['p1', 5]])],
    });
    expect(claimExceedsFinding(s)?.detail).toEqual({
      products: [{ productId: 'p1', claimed: 5, drop: 2 }],
    });
  });

  it('waits for the closing count', () => {
    expect(
      claimExceedsFinding(
        shift({ closing: null, status: 'OPEN', sales: [sale('a', at('10:00'), [['p1', 9]])] }),
      ),
    ).toBeNull();
  });
});

describe('many sales in a very short time', () => {
  const burst = (n: number, gapSeconds: number) =>
    Array.from({ length: n }, (_, i) =>
      sale(`s${i}`, new Date(at('10:00:00').getTime() + i * gapSeconds * 1000), [['p1', 1]]),
    );

  it('finds the densest window', () => {
    const times = burst(6, 10).map((s) => s.occurredAt);
    expect(densestBurst(times, 60)?.count).toBe(6);
    expect(densestBurst(times, 25)?.count).toBe(3);
    expect(densestBurst([], 60)).toBeNull();
  });

  it('flags 5 sales within 60 seconds (the default)', () => {
    expect(burstFinding(shift({ sales: burst(5, 10) }), T)?.detail).toMatchObject({
      count: 5,
      windowSeconds: 60,
    });
  });

  it('does not flag 4 sales, or 5 sales spread over more than a minute', () => {
    expect(burstFinding(shift({ sales: burst(4, 10) }), T)).toBeNull();
    expect(burstFinding(shift({ sales: burst(5, 20) }), T)).toBeNull();
  });

  it('follows changed thresholds', () => {
    expect(burstFinding(shift({ sales: burst(3, 5) }), { ...T, burstCount: 3 })).not.toBeNull();
    expect(
      burstFinding(shift({ sales: burst(5, 20) }), { ...T, burstWindowSeconds: 90 }),
    ).not.toBeNull();
  });
});

describe('outside opening hours', () => {
  it('uses 08:00 to 22:00 when the outlet has no hours', () => {
    const early = sale('a', at('07:30'), [['p1', 1]]);
    const late = sale('b', at('22:30'), [['p1', 1]]);
    const fine = sale('c', at('12:00'), [['p1', 1]]);
    const f = offHoursFinding(shift({ sales: [early, late, fine] }), T);
    expect(f?.kind).toBe('DI_LUAR_JAM');
    expect(f?.detail).toMatchObject({ count: 2, from: '08:00', to: '22:00' });
  });

  it('uses the outlet hours when they are filled in', () => {
    const s = shift({
      outletOpensAt: '10:00',
      outletClosesAt: '21:00',
      sales: [sale('a', at('09:30'), [['p1', 1]]), sale('b', at('21:30'), [['p1', 1]])],
    });
    expect(offHoursFinding(s, T)?.detail).toMatchObject({ count: 2, from: '10:00', to: '21:00' });
    const ok = shift({
      outletOpensAt: '10:00',
      outletClosesAt: '21:00',
      sales: [sale('a', at('10:00'), [['p1', 1]])],
    });
    expect(offHoursFinding(ok, T)).toBeNull();
  });

  it('counts the boundaries as inside', () => {
    const s = shift({
      sales: [sale('a', at('08:00'), [['p1', 1]]), sale('b', at('22:00'), [['p1', 1]])],
    });
    expect(offHoursFinding(s, T)).toBeNull();
  });
});

describe('delayed sync (client and server time differ)', () => {
  const server = at('10:00');
  const withClient = (minutesBehind: number) =>
    sale('a', server, [['p1', 1]], {
      serverTime: server,
      clientTime: new Date(server.getTime() - minutesBehind * 60000),
    });

  it('flags a difference above 30 minutes', () => {
    const f = lateSyncFinding(shift({ sales: [withClient(31)] }), T);
    expect(f?.kind).toBe('SINKRON_TERTUNDA');
    expect(f?.detail).toMatchObject({ count: 1, maxMinutes: 31 });
  });

  it('accepts 30 minutes or less, and sales without a device time', () => {
    expect(lateSyncFinding(shift({ sales: [withClient(30)] }), T)).toBeNull();
    expect(lateSyncFinding(shift({ sales: [sale('a', server, [['p1', 1]])] }), T)).toBeNull();
  });

  it('also catches a device clock that runs ahead', () => {
    expect(lateSyncFinding(shift({ sales: [withClient(-45)] }), T)).not.toBeNull();
  });
});

describe('a day that was opened but never closed', () => {
  const open = shift({ status: 'OPEN', closing: null });

  it('is flagged once the end of the following day has passed', () => {
    expect(unclosedFinding(open, '2026-10-07' as BusinessDate)).toBeNull();
    expect(unclosedFinding(open, '2026-10-08' as BusinessDate)?.kind).toBe('HARI_TIDAK_DITUTUP');
    expect(unclosedFinding(open, '2026-10-20' as BusinessDate)).not.toBeNull();
  });

  it('is never flagged for a closed day', () => {
    expect(unclosedFinding(shift(), '2026-12-01' as BusinessDate)).toBeNull();
  });
});

describe('findShiftAnomalies', () => {
  it('returns every finding of a messy day and nothing for a clean one', () => {
    expect(findShiftAnomalies(shift(), T, '2026-10-06' as BusinessDate)).toEqual([]);
    const messy = shift({
      closing: new Map([
        ['p1', 9],
        ['p2', 5],
      ]),
      sales: [sale('a', at('06:00'), [['p2', 4]])],
    });
    const kinds = findShiftAnomalies(messy, T, '2026-10-06' as BusinessDate).map((f) => f.kind);
    expect(kinds).toEqual(['STOK_BERTAMBAH', 'KLAIM_MELEBIHI_SELISIH', 'DI_LUAR_JAM']);
  });

  it('gives the same findings every time, with stable dedupe keys', () => {
    const messy = shift({
      closing: new Map([
        ['p1', 9],
        ['p2', 6],
      ]),
    });
    const a = findShiftAnomalies(messy, T, '2026-10-06' as BusinessDate);
    const b = findShiftAnomalies(messy, T, '2026-10-06' as BusinessDate);
    expect(a).toEqual(b);
    expect(a.map((f) => f.dedupeKey)).toEqual(['STOK_BERTAMBAH:s1']);
  });
});

describe('statistical outlier DA', () => {
  const month = '2026-10' as YearMonth;
  const peers = [10, 11, 12, 10, 11, 12].map((perDay, i) => ({
    baId: `p${i}`,
    units: perDay * 10,
    activeDays: 10,
  }));

  it('flags a DA more than 2.5 standard deviations above the others', () => {
    const rows = [...peers, { baId: 'star', units: 400, activeDays: 10 }];
    const findings = outlierFindings(rows, month, T);
    expect(findings.map((f) => f.baId)).toEqual(['star']);
    expect(findings[0]?.kind).toBe('BA_OUTLIER');
    expect(findings[0]?.dedupeKey).toBe('BA_OUTLIER:star:2026-10');
    expect(findings[0]?.businessDate).toBe('2026-10-31');
  });

  it('does not flag a DA inside the normal range, or one far below', () => {
    expect(
      outlierFindings([...peers, { baId: 'x', units: 130, activeDays: 10 }], month, T),
    ).toEqual([]);
    expect(
      outlierFindings([...peers, { baId: 'low', units: 1, activeDays: 10 }], month, T),
    ).toEqual([]);
  });

  it('compares units per active day, not totals', () => {
    const rows = [...peers, { baId: 'parttime', units: 120, activeDays: 4 }]; // 30 a day
    expect(outlierFindings(rows, month, T).map((f) => f.baId)).toEqual(['parttime']);
    const fewDays = [...peers, { baId: 'oneday', units: 100, activeDays: 2 }];
    expect(outlierFindings(fewDays, month, T)).toEqual([]);
  });

  it('needs enough other DA and some spread to judge anything', () => {
    expect(
      outlierFindings([{ baId: 'a', units: 500, activeDays: 10 }, ...peers.slice(0, 2)], month, T),
    ).toEqual([]);
    const same = ['a', 'b', 'c', 'd'].map((baId) => ({ baId, units: 100, activeDays: 10 }));
    expect(outlierFindings([...same, { baId: 'e', units: 101, activeDays: 10 }], month, T)).toEqual(
      [],
    );
  });

  it('follows the threshold setting', () => {
    const rows = [...peers, { baId: 'x', units: 140, activeDays: 10 }]; // about 3 standard deviations up
    expect(outlierFindings(rows, month, { ...T, outlierSd: 2.5 }).length).toBe(1);
    expect(outlierFindings(rows, month, { ...T, outlierSd: 6 })).toEqual([]);
  });

  it('standard deviation matches a hand calculation', () => {
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(standardDeviation([])).toBe(0);
  });
});

describe('stock of zero', () => {
  // A counter can be empty: Guardian has not restocked. Zero is a valid count, not "missing".
  const counts = (entries: Array<[string, number]>) => new Map(entries);

  it('opening 0 and closing above 0 is added stock, and is skipped by the claim check', () => {
    const s = shift({
      opening: counts([['p1', 0]]),
      closing: counts([['p1', 4]]),
      sales: [sale('a', at('10:00'), [['p1', 3]])],
    });
    expect(addedStock(s)).toEqual([{ productId: 'p1', added: 4 }]);
    expect(stockAddedFinding(s)?.kind).toBe('STOK_BERTAMBAH');
    expect(claimExceedsFinding(s)).toBeNull();
  });

  it('opening 0, closing 0 and a claim is a claim above the stock difference', () => {
    const s = shift({
      opening: counts([['p1', 0]]),
      closing: counts([['p1', 0]]),
      sales: [sale('a', at('10:00'), [['p1', 2]])],
    });
    expect(stockAddedFinding(s)).toBeNull();
    const found = claimExceedsFinding(s);
    expect(found?.kind).toBe('KLAIM_MELEBIHI_SELISIH');
    expect(found?.detail).toEqual({ products: [{ productId: 'p1', claimed: 2, drop: 0 }] });
  });

  it('opening 0, closing 0 and no claim is nothing to flag', () => {
    const s = shift({
      opening: counts([['p1', 0]]),
      closing: counts([['p1', 0]]),
      sales: [],
    });
    expect(addedStock(s)).toEqual([]);
    expect(stockAddedFinding(s)).toBeNull();
    expect(claimExceedsFinding(s)).toBeNull();
  });

  it('stock that sold down to 0 is fine', () => {
    const s = shift({
      opening: counts([['p1', 3]]),
      closing: counts([['p1', 0]]),
      sales: [sale('a', at('10:00'), [['p1', 3]])],
    });
    expect(claimExceedsFinding(s)).toBeNull();
    expect(stockAddedFinding(s)).toBeNull();
  });

  // R14 changed this rule: a product with no opening line used to be read as an opening count of 0.
  it('a product with no opening line is left out (belum dihitung), never read as 0 and never a crash', () => {
    const s = shift({
      opening: counts([]),
      closing: counts([['p1', 2]]),
      sales: [],
    });
    expect(addedStock(s)).toEqual([]);
    expect(stockAddedFinding(s)).toBeNull();
  });
});
