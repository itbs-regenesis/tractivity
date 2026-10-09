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
export function useAsync<T>(loader: () => Promise<T>, deps: readonly unknown[]) {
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
  return { ...state, reload: run };
}
