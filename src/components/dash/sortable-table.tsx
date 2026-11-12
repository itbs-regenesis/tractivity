'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { usePagination } from '@/lib/use-pagination';
import { cn } from '@/lib/utils';

export type Column<T> = {
  key: string;
  header: string;
  /** Values compared when sorting. Omit to make the column unsortable. */
  sortValue?: (row: T) => number | string;
  cell: (row: T) => ReactNode;
  align?: 'right';
  className?: string;
};

type Props<T> = {
  caption: string;
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Column key and direction to start with. */
  initialSort?: { key: string; direction: 'asc' | 'desc' };
  empty?: ReactNode;
  rowClassName?: (row: T) => string | undefined;
  /** Rows per page (20 unless said otherwise); null shows every row. */
  pageSize?: number | null;
};

/** On a phone the first column (the name) stays put while the other columns scroll under it. */
const STICKY_HEAD = 'max-sm:left-0 max-sm:z-[3] max-sm:min-w-[8.5rem] max-sm:max-w-[10.5rem]';
const STICKY_CELL =
  'max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:min-w-[8.5rem] max-sm:max-w-[10.5rem] max-sm:bg-card max-sm:[box-shadow:6px_0_8px_-6px_rgb(36_92_76/0.25)]';

/**
 * A table whose columns sort on click and that shows 20 rows a page (D110). The sort covers every
 * row, not only the page; changing the sort goes back to page 1. Cells are centred on the row
 * line and numbers use the tabular figures, so a row reads as one line. The caption names the
 * table for screen readers.
 */
export function SortableTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  initialSort,
  empty,
  rowClassName,
  pageSize = PAGE_SIZE,
}: Props<T>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const top = useRef<HTMLDivElement>(null);

  const sorted = useMemo(() => {
    const column = columns.find((c) => c.key === sort?.key);
    if (!sort || !column?.sortValue) return rows;
    const value = column.sortValue;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const order =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'id');
      return order * factor;
    });
  }, [rows, columns, sort]);

  const paged = usePagination(
    sorted,
    `${sort?.key}:${sort?.direction}`,
    pageSize ?? Number.MAX_SAFE_INTEGER,
  );
  const shown = pageSize === null ? sorted : paged.pageRows;

  // a new page starts at the top of the table, not wherever the old page was scrolled to
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of page scrolls
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const box = top.current?.getBoundingClientRect();
    if (box && box.top < 0) top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [paged.page]);

  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div ref={top} className="grid gap-3">
      <ScrollRegion className="max-h-[min(70vh,44rem)] overflow-y-auto overscroll-contain rounded-2xl bg-card clay-flat">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-muted/70 text-left text-xs text-muted-foreground">
            <tr>
              {columns.map((column, index) => {
                const active = sort?.key === column.key;
                const ariaSort = active
                  ? sort.direction === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={column.sortValue ? ariaSort : undefined}
                    className={cn(
                      'sticky top-0 z-[2] bg-muted px-3.5 py-2.5 align-middle font-bold whitespace-nowrap',
                      index === 0 && STICKY_HEAD,
                      column.align === 'right' && 'text-right',
                      column.className,
                    )}
                  >
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSort(
                            active && sort.direction === 'desc'
                              ? { key: column.key, direction: 'asc' }
                              : { key: column.key, direction: 'desc' },
                          )
                        }
                        aria-label={fill(t.common.sortBy, { column: column.header })}
                        className={cn(
                          'hit-slop inline-flex min-h-8 items-center gap-1 rounded-md transition-colors hover:text-foreground',
                          column.align === 'right' && 'flex-row-reverse',
                        )}
                      >
                        {column.header}
                        {active ? (
                          sort.direction === 'asc' ? (
                            <ArrowUp className="size-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="size-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {shown.map((row) => (
              <tr
                key={rowKey(row)}
                className={cn(
                  'data-in align-middle transition-colors duration-150 hover:bg-accent/60',
                  rowClassName?.(row),
                )}
              >
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className={cn(
                      'min-h-12 px-3.5 py-2.5 align-middle',
                      index === 0 && '[overflow-wrap:anywhere]',
                      index === 0 && STICKY_CELL,
                      column.align === 'right' && 'num text-right',
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      {pageSize === null ? null : (
        <Pagination
          page={paged.page}
          pageCount={paged.pageCount}
          total={paged.total}
          pageSize={pageSize}
          onPageChange={paged.setPage}
        />
      )}
    </div>
  );
}
