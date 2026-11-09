'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

/** Every list of the app shows at most this many rows at once (D110). */
export const PAGE_SIZE = 20;

/** The page numbers to show: the first, the last, the current one and its neighbours, with gaps as null. */
export function pageWindow(page: number, pageCount: number): Array<number | null> {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const out: Array<number | null> = [];
  for (const [i, p] of pages.entries()) {
    const before = pages[i - 1];
    if (before !== undefined && p - before > 1) out.push(null);
    out.push(p);
  }
  return out;
}

type Props = {
  /** 1 based */
  page: number;
  pageCount: number;
  total: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  className?: string;
};

/**
 * Page controls under a list that holds more than one page. On a wide screen: the range shown, then
 * Previous, the page numbers and Next. On a phone: Previous, "Halaman 2 dari 5" and Next, with
 * thumb sized buttons. Nothing is drawn when everything fits on one page.
 */
export function Pagination({
  page,
  pageCount,
  total,
  pageSize = PAGE_SIZE,
  onPageChange,
  className,
}: Props) {
  if (pageCount <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav
      aria-label={t.pagination.label}
      className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}
    >
      <p className="num text-sm text-muted-foreground" aria-live="polite">
        {fill(t.pagination.range, { from, to, total })}
      </p>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label={t.pagination.previous}
        >
          <ChevronLeft aria-hidden="true" />
          <span className="max-sm:sr-only">{t.pagination.previous}</span>
        </Button>
        <p className="num px-2 text-sm font-bold sm:hidden">
          {fill(t.pagination.pageOf, { page, count: pageCount })}
        </p>
        <ol className="hidden items-center gap-1 sm:flex">
          {pageWindow(page, pageCount).map((p, i) =>
            p === null ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: the gap has no identity of its own
              <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted-foreground">
                ...
              </li>
            ) : (
              <li key={p}>
                <button
                  type="button"
                  aria-label={fill(t.pagination.goTo, { page: p })}
                  aria-current={p === page ? 'page' : undefined}
                  onClick={() => onPageChange(p)}
                  className={cn(
                    'num h-10 min-w-10 rounded-xl px-2 text-sm font-bold transition-[background-color,color,transform] duration-150 active:scale-95',
                    p === page
                      ? 'bg-primary text-primary-foreground clay-flat'
                      : 'text-foreground hover:bg-accent',
                  )}
                >
                  {p}
                </button>
              </li>
            ),
          )}
        </ol>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
          aria-label={t.pagination.next}
        >
          <span className="max-sm:sr-only">{t.pagination.next}</span>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

/**
 * For a list the server pages with a cursor (the sales log, the audit log): the total is not known,
 * so only Previous and Next, and the number of the page.
 */
export function CursorPager({
  page,
  hasPrevious,
  hasNext,
  busy,
  onPrevious,
  onNext,
  count,
  className,
}: {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  busy?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  count: number;
  className?: string;
}) {
  if (!hasPrevious && !hasNext) return null;
  return (
    <nav
      aria-label={t.pagination.label}
      className={cn('flex flex-wrap items-center justify-between gap-2', className)}
    >
      <p className="num text-sm text-muted-foreground" aria-live="polite">
        {fill(t.pagination.cursorPage, { page, count })}
      </p>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasPrevious || busy}
          onClick={onPrevious}
          aria-label={t.pagination.previous}
        >
          <ChevronLeft aria-hidden="true" />
          <span className="max-sm:sr-only">{t.pagination.previous}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={busy === true}
          disabled={!hasNext}
          onClick={onNext}
          aria-label={t.pagination.next}
        >
          <span className="max-sm:sr-only">{t.pagination.next}</span>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
