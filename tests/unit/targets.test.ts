import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BusinessDate, YearMonth } from '../../src/domain/dates';
import { milestoneReached, paceOf } from '../../src/domain/targets';

const day = (text: string) => text as BusinessDate;
const month = (text: string) => text as YearMonth;

describe('paceOf', () => {
  it('projects linearly from the days elapsed, today included', () => {
    // 10 of 30 days elapsed, 10M of a 30M target: projected 30M, exactly on track
    const pace = paceOf(30_000_000, 10_000_000, month('2026-09'), day('2026-09-10'));
    expect(pace).toMatchObject({
      status: 'on_track',
      projected: 30_000_000,
      projectedBps: 10_000,
      attainmentBps: 3_333,
      daysLeft: 20,
      requiredPerDay: 1_000_000,
    });
  });

  it('puts the 80 and 100 percent boundaries on the documented side', () => {
    // 15 of 30 days: projected = achieved * 2
    const at = (achieved: number) =>
      paceOf(1_000, achieved, month('2026-09'), day('2026-09-15')).status;
    expect(at(500)).toBe('on_track'); // projected 1000 = 100 %
    expect(at(499)).toBe('watch'); // projected 998
    expect(at(400)).toBe('watch'); // projected 800 = 80 %
    expect(at(399)).toBe('behind'); // projected 798
  });

  it('rounds the required daily amount up so the target is really reached', () => {
    const pace = paceOf(1_000_000, 0, month('2026-09'), day('2026-09-28')); // 2 days left
    expect(pace.requiredPerDay).toBe(500_000);
    expect(paceOf(1_000_001, 0, month('2026-09'), day('2026-09-28')).requiredPerDay).toBe(500_001);
  });

  it('counts today as the one remaining day on the last day of the month', () => {
    const pace = paceOf(900_000, 600_000, month('2026-09'), day('2026-09-30'));
    expect(pace.daysLeft).toBe(1);
    expect(pace.requiredPerDay).toBe(300_000);
    expect(pace.projected).toBe(600_000);
  });

  it('treats a past month as finished and a future month as not started', () => {
    const past = paceOf(1_000, 700, month('2026-08'), day('2026-09-12'));
    expect(past).toMatchObject({
      status: 'behind',
      projected: 700,
      daysLeft: 0,
      requiredPerDay: 0,
      elapsedBps: 10_000,
    });
    const future = paceOf(1_000, 0, month('2026-10'), day('2026-09-12'));
    expect(future).toMatchObject({ status: 'on_track', elapsedBps: 0, daysLeft: 31 });
  });

  it('reports no target when the target is zero, and never goes below zero', () => {
    expect(paceOf(0, 5_000, month('2026-09'), day('2026-09-10')).status).toBe('no_target');
    const negative = paceOf(1_000, -200, month('2026-09'), day('2026-09-10'));
    expect(negative.attainmentBps).toBe(0);
    expect(negative.projected).toBe(0);
  });

  it('handles the first day and leap February', () => {
    expect(paceOf(31_000, 1_000, month('2026-10'), day('2026-10-01')).projected).toBe(31_000);
    expect(paceOf(29_000, 1_000, month('2028-02'), day('2028-02-29')).projected).toBe(1_000);
    expect(paceOf(29_000, 1_000, month('2028-02'), day('2028-02-01')).projected).toBe(29_000);
  });

  it('is monotonic: more achieved never lowers the status or the projection', () => {
    const order = { no_target: -1, behind: 0, watch: 1, on_track: 2 } as const;
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.integer({ min: 1, max: 30 }),
        (target, achieved, extra, dayNumber) => {
          const today = day(`2026-09-${String(dayNumber).padStart(2, '0')}`);
          const a = paceOf(target, achieved, month('2026-09'), today);
          const b = paceOf(target, achieved + extra, month('2026-09'), today);
          expect(order[b.status]).toBeGreaterThanOrEqual(order[a.status]);
          expect(b.projected).toBeGreaterThanOrEqual(a.projected);
          expect(b.requiredPerDay).toBeLessThanOrEqual(a.requiredPerDay);
        },
      ),
    );
  });
});

describe('milestoneReached', () => {
  it('names the highest milestone reached', () => {
    expect(milestoneReached(4_999)).toBeNull();
    expect(milestoneReached(5_000)).toBe(50);
    expect(milestoneReached(7_999)).toBe(50);
    expect(milestoneReached(8_000)).toBe(80);
    expect(milestoneReached(10_000)).toBe(100);
    expect(milestoneReached(25_000)).toBe(100);
  });
});
