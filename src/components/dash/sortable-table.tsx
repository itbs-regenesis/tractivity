'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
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
};

/** A table whose columns sort on click. The caption names it for screen readers. */
/** On a phone the first column (the name) stays put while the other columns scroll under it. */
const STICKY_HEAD =
  'max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:max-w-[10.5rem] max-sm:bg-muted';
const STICKY_CELL =
  'max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:max-w-[10.5rem] max-sm:bg-card max-sm:[box-shadow:6px_0_8px_-6px_rgb(66_86_150/0.25)]';

export function SortableTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  initialSort,
  empty,
  rowClassName,
}: Props<T>) {
  const [sort, setSort] = useState(initialSort ?? null);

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

  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <ScrollRegion className="rounded-2xl bg-card clay-flat">
      <table className="w-full min-w-max text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted text-left text-xs text-muted-foreground">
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
                    'px-3 py-2 font-semibold',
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
                        'inline-flex min-h-9 items-center gap-1',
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
        <tbody className="divide-y">
          {sorted.map((row) => (
            <tr key={rowKey(row)} className={cn('align-top', rowClassName?.(row))}>
              {columns.map((column, index) => (
                <td
                  key={column.key}
                  className={cn(
                    'px-3 py-2',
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
  );
}
