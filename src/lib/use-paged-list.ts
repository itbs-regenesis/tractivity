'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api-client';

type Page<T> = { items: T[]; nextCursor: string | null };

/**
 * A cursor paginated list that restarts when `query` changes and can load more. Answers that
 * arrive for an older query are ignored.
 */
export function usePagedList<T>(
  path: string,
  query: Record<string, string | number | undefined>,
  enabled = true,
) {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const ticket = useRef(0);
  const queryKey = JSON.stringify([path, query]);
  const queryRef = useRef(query);
  queryRef.current = query;

  const load = useCallback(
    async (cursor: string | null) => {
      const mine = ++ticket.current;
      if (cursor) setLoadingMore(true);
      else setStatus('loading');
      try {
        const page = await api<Page<T>>('GET', path, {
          query: { ...queryRef.current, cursor: cursor ?? undefined },
        });
        if (mine !== ticket.current) return;
        setItems((previous) => (cursor ? [...previous, ...page.items] : page.items));
        setNextCursor(page.nextCursor);
        setStatus('ready');
      } catch (e) {
        if (mine !== ticket.current) return;
        setError(e);
        setStatus('error');
      } finally {
        if (mine === ticket.current) setLoadingMore(false);
      }
    },
    [path],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKey stands for the query contents
  useEffect(() => {
    if (enabled) void load(null);
  }, [queryKey, enabled, load]);

  return {
    items,
    status,
    error,
    loadingMore,
    hasMore: nextCursor !== null,
    loadMore: () => (nextCursor ? load(nextCursor) : Promise.resolve()),
    reload: () => load(null),
  };
}
