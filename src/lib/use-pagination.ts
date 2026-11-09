'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE } from '@/components/ui/pagination';

/**
 * Pages a list that is already in memory. The page goes back to 1 when `resetKey` changes (another
 * filter, another sort) and is held inside the real range when the list gets shorter.
 */
export function usePagination<T>(rows: readonly T[], resetKey: unknown = '', pageSize = PAGE_SIZE) {
  const [requested, setRequested] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(requested, pageCount);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new key sends the list back to its first page
  useEffect(() => setRequested(1), [resetKey]);

  const pageRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [rows, page, pageSize],
  );
  return { page, setPage: setRequested, pageCount, total: rows.length, pageRows, pageSize };
}

type Page<T> = { items: T[]; nextCursor: string | null };

/**
 * Pages a list that the server cuts with a cursor. It keeps the pages it has fetched, so Previous
 * is instant and never asks again, and Next asks only for a page it does not have. `key` says
 * which list this is (the filters): a new key starts again from the first page.
 */
export function useCursorPages<T>(
  key: string,
  fetchPage: (cursor: string | null) => Promise<Page<T>>,
) {
  const [pages, setPages] = useState<Array<Page<T>>>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fetcher = useRef(fetchPage);
  fetcher.current = fetchPage;
  const latest = useRef(0);

  const first = useCallback(() => {
    const ticket = ++latest.current;
    setStatus('loading');
    setIndex(0);
    fetcher.current(null).then(
      (page) => {
        if (ticket !== latest.current) return;
        setPages([page]);
        setStatus('ready');
      },
      (e: unknown) => {
        if (ticket !== latest.current) return;
        setError(e);
        setStatus('error');
      },
    );
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key starts the list again
  useEffect(first, [key, first]);

  const current = pages[index];
  const next = useCallback(async () => {
    if (pages[index + 1]) {
      setIndex(index + 1);
      return;
    }
    const cursor = pages[index]?.nextCursor;
    if (!cursor || busy) return;
    const ticket = latest.current;
    setBusy(true);
    try {
      const page = await fetcher.current(cursor);
      if (ticket !== latest.current) return;
      setPages((p) => [...p.slice(0, index + 1), page]);
      setIndex(index + 1);
    } catch (e) {
      setError(e);
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }, [pages, index, busy]);

  return {
    status,
    error,
    items: current?.items ?? [],
    page: index + 1,
    hasPrevious: index > 0,
    hasNext: Boolean(pages[index + 1] ?? current?.nextCursor),
    busy,
    previous: () => setIndex((i) => Math.max(0, i - 1)),
    next,
    reload: first,
  };
}
