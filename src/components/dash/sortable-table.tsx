'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { usePagination } from '@/lib/use-pagination';
import { cn } from '@/lib/utils';

/**
 * What a column holds, which decides its width (R11):
 *  - name     the first column, a store or a person: 14 rem at least, wraps at word boundaries only;
 *  - text     free text: 10 to 28 rem, wraps at word boundaries only (use LongText for very long text);
 *  - short    a date, a status, a small label: one line, as wide as its content;
 *  - number   a figure: one line, 5 rem at least, right aligned;
 *  - actions  buttons: one line, 7 rem at least.
 * When a column does not say, it is read from the data: figures and short values stay on one line,
 * long values are text. A word is never split in the middle (no overflow-wrap anywhere).
 */
export type ColumnKind = 'name' | 'text' | 'short' | 'number' | 'actions';

export type Column<T> = {
  key: string;
  header: string;
  kind?: ColumnKind;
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

/**
 * The first column (the name) stays put while the other columns scroll under it, at every width:
 * a table wider than its box scrolls inside the box instead of squeezing its columns (R11).
 */
const STICKY_HEAD = 'left-0 z-[3]';
const STICKY_CELL =
  'sticky left-0 z-[1] bg-card [box-shadow:6px_0_8px_-6px_rgb(36_92_76/0.25)] max-sm:min-w-[10rem] max-sm:max-w-[12rem]';

/**
 * Widths and wrapping per kind. Wrapping is at word boundaries. `break-word` only splits a token that is wider than
 * the column's own maximum (a pasted address, hostile text): unlike `anywhere` it does not shrink the column's
 * smallest width, so an ordinary name is never cut into letters.
 */
export const KIND_CLASS: Record<ColumnKind, string> = {
  name: 'min-w-[14rem] max-w-[22rem] whitespace-normal [overflow-wrap:break-word] [word-break:normal]',
  text: 'min-w-[10rem] max-w-[28rem] whitespace-normal [overflow-wrap:break-word] [word-break:normal]',
  short: 'whitespace-nowrap',
  number: 'min-w-[5rem] whitespace-nowrap',
  actions: 'min-w-[7rem] whitespace-nowrap',
};

/** A value this short, in every row shown, stays on one line (a date, a status, a code). */
const SHORT_LIMIT = 18;

/**
 * The kind of a column: what it says, else what its data shows. Figures and short values are one
 * line; the first column is a name; anything longer is text.
 */
export function kindOf<T>(
  column: Column<T>,
  index: number,
  rows: readonly T[],
  actionsHeader: string,
): ColumnKind {
  if (column.kind) return column.kind;
  if (index === 0) return 'name';
  if (column.align === 'right') return 'number';
  if (column.header === actionsHeader) return 'actions';
  if (column.sortValue) {
    const value = column.sortValue;
    let longest = 0;
    for (const row of rows) longest = Math.max(longest, String(value(row)).length);
    return longest <= SHORT_LIMIT ? 'short' : 'text';
  }
  return 'text';
}

/**
 * Very long text in a table cell: three lines, then "lihat selengkapnya". Only words wrap, and the
 * full text is one tap away, so a row never grows without limit.
 */
export function LongText({ text, lines = 3 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > lines * 60;
  return (
    <span className="grid gap-1">
      <span
        className={cn(!open && long && 'overflow-hidden')}
        style={
          !open && long
            ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical' }
            : undefined
        }
      >
        {text}
      </span>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="hit-slop w-fit text-xs font-semibold text-primary-text underline-offset-2 hover:underline"
        >
          {open ? t.common.showLess : t.common.showMore}
        </button>
      ) : null}
    </span>
  );
}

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

  // what each column holds, read once from the rows on screen
  const kinds = columns.map((column, index) => kindOf(column, index, shown, t.common.actions));
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div ref={top} className="grid gap-3">
      <ScrollRegion className="max-h-[min(70vh,44rem)] overflow-y-auto overscroll-contain rounded-2xl bg-card clay-flat">
        <table className="w-max min-w-full text-sm">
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
                      kinds[index] === 'name' && 'min-w-[14rem] max-sm:min-w-[10rem]',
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
                      KIND_CLASS[kinds[index] ?? 'text'],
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
