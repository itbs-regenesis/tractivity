import { describe, expect, it } from 'vitest';
import type { BusinessDate } from '@/domain/dates';
import {
  effectiveSettings,
  SETTING_KEYS,
  SETTING_SPECS,
  settingProblem,
  thresholdsProblem,
} from '@/domain/settings';
import {
  aggregateVerifier,
  CLIENT_TIME_MAX_AGE_MS,
  checkStockCount,
  judgeVoid,
  mergeSaleLines,
  resolveOccurredAt,
  syncLagMinutes,
  withinCancelWindow,
} from '@/domain/shift';

const NOW = new Date('2026-10-26T08:00:00Z'); // 15:00 Monday in Jakarta
const minutes = (n: number) => n * 60 * 1000;

describe('resolveOccurredAt: the server clock is the authority', () => {
  it('trusts a device time inside the allowed window', () => {
    const client = new Date(NOW.getTime() - minutes(20));
    expect(resolveOccurredAt(client, NOW)).toEqual({
      occurredAt: client,
      clientTimeAccepted: true,
    });
    expect(resolveOccurredAt(NOW, NOW).clientTimeAccepted).toBe(true);
  });

  it('keeps a sale made last evening in last evening even when it syncs the next morning', () => {
    const lastEvening = new Date('2026-10-25T13:00:00Z'); // 20:00 on Sunday, Jakarta
    const result = resolveOccurredAt(lastEvening, NOW);
    expect(result.occurredAt).toEqual(lastEvening);
  });

  it('refuses to backdate more than a day: falls back to the server time', () => {
    const tooOld = new Date(NOW.getTime() - CLIENT_TIME_MAX_AGE_MS - 1);
    expect(resolveOccurredAt(tooOld, NOW)).toEqual({ occurredAt: NOW, clientTimeAccepted: false });
    const justInside = new Date(NOW.getTime() - CLIENT_TIME_MAX_AGE_MS);
    expect(resolveOccurredAt(justInside, NOW).clientTimeAccepted).toBe(true);
  });

  it('does not let a clock that runs far ahead move data into the future', () => {
    const ahead = new Date(NOW.getTime() + minutes(11));
    expect(resolveOccurredAt(ahead, NOW)).toEqual({ occurredAt: NOW, clientTimeAccepted: false });
    expect(resolveOccurredAt(new Date(NOW.getTime() + minutes(9)), NOW).clientTimeAccepted).toBe(
      true,
    );
  });

  it('uses the server time without a device time or with garbage', () => {
    expect(resolveOccurredAt(null, NOW).occurredAt).toEqual(NOW);
    expect(resolveOccurredAt(new Date('nonsense'), NOW).occurredAt).toEqual(NOW);
  });

  it('measures how far behind the device was', () => {
    expect(syncLagMinutes(new Date(NOW.getTime() - minutes(45)), NOW)).toBe(45);
    expect(syncLagMinutes(null, NOW)).toBeNull();
  });
});

describe('cancel window and void permissions', () => {
  const base = {
    actor: 'BA' as const,
    actorIsOwner: true,
    saleBusinessDate: '2026-10-26' as BusinessDate,
    voided: false,
    serverTime: new Date(NOW.getTime() - minutes(3)),
    now: NOW,
    cancelWindowMinutes: 5,
  };

  it('knows the 5 minute window', () => {
    expect(withinCancelWindow(new Date(NOW.getTime() - minutes(5)), NOW, 5)).toBe(true);
    expect(withinCancelWindow(new Date(NOW.getTime() - minutes(5) - 1), NOW, 5)).toBe(false);
  });

  it('a BA cancels their own fresh sale without a reason', () => {
    expect(judgeVoid(base)).toEqual({ ok: true, needsReason: false });
  });

  it('after the window the same day needs a reason', () => {
    const later = { ...base, serverTime: new Date(NOW.getTime() - minutes(120)) };
    expect(judgeVoid(later)).toEqual({ ok: true, needsReason: true });
  });

  it('a BA cannot void another day, another BA sale, or a voided sale', () => {
    expect(judgeVoid({ ...base, saleBusinessDate: '2026-10-25' as BusinessDate })).toEqual({
      ok: false,
      reason: 'other_day',
    });
    expect(judgeVoid({ ...base, actorIsOwner: false })).toEqual({ ok: false, reason: 'not_owner' });
    expect(judgeVoid({ ...base, voided: true })).toEqual({ ok: false, reason: 'already_voided' });
  });

  it('the day follows the Jakarta calendar, not UTC', () => {
    const justAfterMidnight = new Date('2026-10-25T17:30:00Z'); // 00:30 on the 26th in Jakarta
    expect(
      judgeVoid({
        ...base,
        now: justAfterMidnight,
        serverTime: justAfterMidnight,
        saleBusinessDate: '2026-10-26' as BusinessDate,
      }).ok,
    ).toBe(true);
    expect(
      judgeVoid({
        ...base,
        now: justAfterMidnight,
        serverTime: justAfterMidnight,
        saleBusinessDate: '2026-10-25' as BusinessDate,
      }),
    ).toEqual({ ok: false, reason: 'other_day' });
  });

  it('a Manager can void any sale of any day, always with a reason', () => {
    const verdict = judgeVoid({
      ...base,
      actor: 'MANAGER',
      actorIsOwner: false,
      saleBusinessDate: '2026-01-02' as BusinessDate,
    });
    expect(verdict).toEqual({ ok: true, needsReason: true });
    expect(judgeVoid({ ...base, actor: 'MANAGER', voided: true })).toEqual({
      ok: false,
      reason: 'already_voided',
    });
  });
});

describe('checkStockCount', () => {
  const active = new Set(['a', 'b', 'c']);
  it('accepts a complete count', () => {
    expect(
      checkStockCount(
        [
          { productId: 'a', qty: 0 },
          { productId: 'b', qty: 6 },
          { productId: 'c', qty: 999 },
        ],
        active,
        999,
      ),
    ).toEqual([]);
  });

  it('accepts a count where every product is 0 (an empty counter is a valid count)', () => {
    expect(
      checkStockCount(
        [
          { productId: 'a', qty: 0 },
          { productId: 'b', qty: 0 },
          { productId: 'c', qty: 0 },
        ],
        active,
        999,
      ),
    ).toEqual([]);
  });

  it('reports missing, unknown, repeated and out of range products', () => {
    const issues = checkStockCount(
      [
        { productId: 'a', qty: 1 },
        { productId: 'a', qty: 2 },
        { productId: 'z', qty: 1 },
        { productId: 'b', qty: -1 },
        { productId: 'c', qty: 1000 },
      ],
      active,
      999,
    );
    expect(issues).toEqual([
      { code: 'unknown', productId: 'a' },
      { code: 'unknown', productId: 'z' },
      { code: 'invalid', productId: 'b' },
      { code: 'invalid', productId: 'c' },
    ]);
    expect(checkStockCount([{ productId: 'a', qty: 1 }], active, 999)).toEqual([
      { code: 'missing', productId: 'b' },
      { code: 'missing', productId: 'c' },
    ]);
  });

  it('refuses fractions', () => {
    expect(
      checkStockCount(
        [
          { productId: 'a', qty: 1.5 },
          { productId: 'b', qty: 1 },
          { productId: 'c', qty: 1 },
        ],
        active,
        999,
      ),
    ).toEqual([{ code: 'invalid', productId: 'a' }]);
  });
});

describe('mergeSaleLines and the verifier seam', () => {
  it('merges lines of the same product in order of first appearance', () => {
    expect(
      mergeSaleLines([
        { productId: 'b', qty: 1 },
        { productId: 'a', qty: 2 },
        { productId: 'b', qty: 3 },
      ]),
    ).toEqual([
      { productId: 'b', qty: 4 },
      { productId: 'a', qty: 2 },
    ]);
  });

  it('the only verifier today trusts the aggregate quantity', () => {
    expect(aggregateVerifier.verify({ productId: 'a', qty: 3 })).toBe(3);
    expect(aggregateVerifier.verify({ productId: 'a', qty: 3, serial: 'X1' })).toBe(3);
  });
});

describe('settings', () => {
  it('has the documented defaults', () => {
    const s = effectiveSettings({});
    expect(s).toMatchObject({
      status_red_below: 70,
      status_green_from: 100,
      max_stock_qty: 999,
      max_sale_item_qty: 50,
      cancel_window_minutes: 5,
      late_sync_minutes: 30,
      burst_count: 5,
      burst_window_seconds: 60,
      hours_start: '08:00',
      hours_end: '22:00',
      outlier_sd: 2.5,
      low_stock_units: 3,
      stock_visit_stale_days: 14,
    });
  });

  it('takes stored values over the defaults and ignores invalid or unknown ones', () => {
    const s = effectiveSettings({
      status_red_below: 60,
      max_sale_item_qty: 'many',
      nonsense: 3,
      hours_start: '07:30',
    });
    expect(s.status_red_below).toBe(60);
    expect(s.max_sale_item_qty).toBe(50);
    expect(s.hours_start).toBe('07:30');
  });

  it('validates each kind of value', () => {
    expect(settingProblem('max_stock_qty', 1000)).toBeNull();
    expect(settingProblem('max_stock_qty', 0)).toBe('too_small');
    expect(settingProblem('max_stock_qty', 1e9)).toBe('too_large');
    expect(settingProblem('max_stock_qty', 5.5)).toBe('not_an_integer');
    expect(settingProblem('max_stock_qty', '5')).toBe('not_a_number');
    expect(settingProblem('outlier_sd', 3.2)).toBeNull();
    expect(settingProblem('hours_end', '24:00')).toBe('not_a_clock_time');
    expect(settingProblem('hours_end', '23:59')).toBeNull();
  });

  it('every default is valid for its own rule', () => {
    for (const key of SETTING_KEYS)
      expect(settingProblem(key, SETTING_SPECS[key].default)).toBeNull();
  });

  it('the red threshold must stay below the green one', () => {
    expect(thresholdsProblem(effectiveSettings({}))).toBeNull();
    expect(
      thresholdsProblem(effectiveSettings({ status_red_below: 120, status_green_from: 100 })),
    ).toBe('thresholds_cross');
  });
});
