import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gracefulExit, inFlight, requestStarted } from '@/server/shutdown';

describe('stopping the app', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts the requests being served, once each', () => {
    const before = inFlight();
    const a = requestStarted();
    const b = requestStarted();
    expect(inFlight()).toBe(before + 2);
    a();
    a(); // a second call does nothing
    expect(inFlight()).toBe(before + 1);
    b();
    expect(inFlight()).toBe(before);
  });

  it('waits for the requests in flight, then exits with 143 after a short pause', () => {
    let waiting = 2;
    const exit = vi.fn();
    const stop = gracefulExit({ count: () => waiting, exit, settleMs: 500, maxWaitMs: 15_000 });
    stop('SIGTERM');
    vi.advanceTimersByTime(3_000);
    expect(exit).not.toHaveBeenCalled();
    waiting = 0;
    vi.advanceTimersByTime(150);
    expect(exit).not.toHaveBeenCalled(); // the last answer is still being written
    vi.advanceTimersByTime(600);
    expect(exit).toHaveBeenCalledExactlyOnceWith(143);
  });

  it('does not wait for ever for a request that never ends', () => {
    const exit = vi.fn();
    const stop = gracefulExit({ count: () => 1, exit, settleMs: 100, maxWaitMs: 2_000 });
    stop('SIGINT');
    vi.advanceTimersByTime(1_900);
    expect(exit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(exit).toHaveBeenCalledExactlyOnceWith(130);
  });

  it('a second signal does not start a second wait', () => {
    const exit = vi.fn();
    const stop = gracefulExit({ count: () => 0, exit, settleMs: 100 });
    stop('SIGTERM');
    stop('SIGTERM');
    stop('SIGINT');
    vi.advanceTimersByTime(1_000);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
