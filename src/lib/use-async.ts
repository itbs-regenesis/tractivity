'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type AsyncState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'error'; data: null; error: unknown };

/**
 * Runs an async loader on mount and whenever `deps` change; `reload` runs it again. Out of order
 * answers are ignored, so a slow earlier request can never overwrite a newer one.
 */
export function useAsync<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[],
  options: {
    /**
     * Fetch again every so many milliseconds while the tab is in view, replacing the data quietly
     * (no skeleton, no flicker, and a failed refresh keeps what is on screen). For figures that
     * other people change while you look, such as what the BAs record during the day.
     */
    pollMs?: number;
  } = {},
) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading', data: null, error: null });
  const latest = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const run = useCallback(() => {
    const ticket = ++latest.current;
    setState({ status: 'loading', data: null, error: null });
    loaderRef.current().then(
      (data) => {
        if (ticket === latest.current) setState({ status: 'ready', data, error: null });
      },
      (error: unknown) => {
        if (ticket === latest.current) setState({ status: 'error', data: null, error });
      },
    );
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists what should re-run the loader
  useEffect(run, deps);

  const { pollMs } = options;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists what should re-run the loader
  useEffect(() => {
    if (!pollMs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const ticket = ++latest.current;
      loaderRef.current().then(
        (data) => {
          if (ticket === latest.current) setState({ status: 'ready', data, error: null });
        },
        () => undefined,
      );
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [pollMs, ...deps]);

  return { ...state, reload: run };
}
