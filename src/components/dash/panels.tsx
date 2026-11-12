'use client';

import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { ErrorState } from '@/components/states/error-state';
import { ChartSkeleton, ListSkeleton, TableSkeleton } from '@/components/states/skeletons';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPct } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { cn } from '@/lib/utils';

/** The loading shape of a panel: the one that looks like what is about to arrive. */
export type PanelSkeleton = 'lines' | 'bars' | 'chart' | 'table' | 'list';

function PanelLoading({ shape }: { shape: PanelSkeleton }) {
  if (shape === 'chart') return <ChartSkeleton />;
  if (shape === 'table')
    return <TableSkeleton rows={5} columns={4} className="bg-transparent shadow-none" />;
  if (shape === 'list') return <ListSkeleton rows={3} />;
  if (shape === 'bars') {
    return (
      <div className="grid gap-3.5" role="status" aria-busy="true" aria-label={t.common.loading}>
        {[88, 70, 56, 40].map((width) => (
          <div key={width} className="grid gap-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-2 rounded-full" style={{ width: `${width}%` }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-2" role="status" aria-busy="true" aria-label={t.common.loading}>
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-6 w-5/6" />
      <Skeleton className="h-6 w-4/6" />
    </div>
  );
}

/**
 * A titled card that shows a skeleton while loading and an error with a retry when it fails. The
 * title is a real heading, so a screen reader can jump from card to card.
 */
export function Panel({
  title,
  action,
  status,
  onRetry,
  children,
  className,
  errorTitle,
  skeleton = 'lines',
}: {
  title: string;
  action?: ReactNode;
  status: 'loading' | 'ready' | 'error';
  onRetry?: () => void;
  children: ReactNode;
  className?: string;
  errorTitle?: string;
  skeleton?: PanelSkeleton;
}) {
  return (
    <Card className={cn('gap-4 py-5', className)}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5">
        <h2 className="text-base leading-snug">{title}</h2>
        {action ? <div className="max-w-full">{action}</div> : null}
      </CardHeader>
      <CardContent className="px-5">
        {status === 'loading' ? (
          <PanelLoading shape={skeleton} />
        ) : status === 'error' ? (
          <ErrorState {...(errorTitle && { title: errorTitle })} {...(onRetry && { onRetry })} />
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

/** One headline figure with how it moved against the period before. */
export function StatCard({
  label,
  value,
  previous,
  hint,
}: {
  label: string;
  value: string;
  /** Percent change against the previous period, or null when there is nothing to compare. */
  previous?: number | null;
  hint?: string;
}) {
  let delta: ReactNode = null;
  if (previous !== undefined) {
    if (previous === null) {
      delta = <span className="text-xs text-muted-foreground">{t.dash.overview.noPrevious}</span>;
    } else {
      const up = previous > 0.05;
      const down = previous < -0.05;
      const Icon = up ? ArrowUpRight : down ? ArrowDownRight : ArrowRight;
      const word = up ? t.dash.overview.up : down ? t.dash.overview.down : t.dash.overview.same;
      delta = (
        <span
          className={cn(
            'inline-flex items-center gap-1 text-xs font-medium',
            up ? 'text-success' : down ? 'text-danger' : 'text-muted-foreground',
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          <span className="sr-only">{word} </span>
          {fill(t.dash.overview.vsPrevious, { pct: formatPct(Math.abs(previous)) })}
        </span>
      );
    }
  }
  return (
    <Card className="gap-1 py-4">
      <CardContent className="grid gap-1 px-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="num text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
          {value}
        </p>
        {delta}
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Percent change from `before` to `now`, or null when there was nothing before. */
export function changePct(now: number, before: number): number | null {
  return before === 0 ? null : ((now - before) / before) * 100;
}

/** Horizontal bars for a ranking. Each row is text first (name and number), the bar is a bonus. */
export function BarList({
  rows,
  format,
  empty,
}: {
  rows: Array<{ key: string; label: string; sublabel?: string | null; value: number }>;
  format: (value: number) => string;
  empty: ReactNode;
}) {
  if (rows.length === 0) return <>{empty}</>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="grid gap-2.5">
      {rows.map((row, index) => (
        <li key={row.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              <span className="num mr-2 text-xs text-muted-foreground">{index + 1}</span>
              <span className="font-medium">{row.label}</span>
              {row.sublabel ? (
                <span className="ml-2 text-xs text-muted-foreground">{row.sublabel}</span>
              ) : null}
            </span>
            <span className="num font-semibold">{format(row.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200"
              style={{ width: `${(row.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function EmptyLine({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-dashed px-4 py-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
