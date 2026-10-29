'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type PollState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null; refreshing: boolean }
  | { status: 'error'; data: null; error: unknown };

/**
 * Loads data now and again every `intervalMs` while the page is visible. A refresh keeps showing
 * the old data (no flash of a skeleton); a failed refresh keeps the old data and tries again on
 * the next tick. Out of order answers are ignored.
 */
export function usePoll<T>(loader: () => Promise<T>, intervalMs: number, deps: readonly unknown[]) {
  const [state, setState] = useState<PollState<T>>({ status: 'loading', data: null, error: null });
  const latest = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const run = useCallback((silent: boolean) => {
    const ticket = ++latest.current;
    setState((prev) =>
      silent && prev.status === 'ready'
        ? { ...prev, refreshing: true }
        : { status: 'loading', data: null, error: null },
    );
    loaderRef.current().then(
      (data) => {
        if (ticket !== latest.current) return;
        setState({ status: 'ready', data, error: null, refreshing: false });
        setUpdatedAt(new Date());
      },
      (error: unknown) => {
        if (ticket !== latest.current) return;
        setState((prev) =>
          silent && prev.status === 'ready'
            ? { ...prev, refreshing: false }
            : { status: 'error', data: null, error },
        );
      },
    );
  }, []);

  const load = useCallback(() => run(false), [run]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists what should reload
  useEffect(load, deps);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') run(true);
    };
    // Each tab waits a slightly different time (plus or minus 15 percent), so several dashboards
    // that were opened together do not all ask at the same second, again and again.
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          tick();
          schedule();
        },
        intervalMs * (0.85 + Math.random() * 0.3),
      );
    };
    schedule();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs, run]);

  return { ...state, updatedAt, reload: () => run(false), refresh: () => run(true) };
}
