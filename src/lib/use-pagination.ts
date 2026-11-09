'use client';

import { useEffect, useMemo, useState } from 'react';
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
