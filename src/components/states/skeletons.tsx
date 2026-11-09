import { Skeleton } from '@/components/ui/skeleton';
import { id } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

/**
 * Loading shapes that match the real blocks (D109): the same heights and the same grid, so when
 * the data lands nothing moves. Every one is announced once as "Memuat" and hides its parts from
 * the screen reader.
 */
function Frame({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={id.common.loading} className={className}>
      {children}
    </div>
  );
}

/** A row of figure cards: a label, a big number, a small line. The page gives the same grid its real cards use. */
export function StatsSkeleton({
  count = 4,
  className = 'grid-cols-2 gap-3 md:grid-cols-4',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <Frame className={cn('grid', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
          key={i}
          className="grid gap-2 rounded-[var(--radius-card)] bg-card p-4 clay-flat"
        >
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      ))}
    </Frame>
  );
}

/** A table: a header line and rows at the real row height. */
export function TableSkeleton({
  rows = 6,
  columns = 5,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <Frame className={cn('overflow-hidden rounded-2xl bg-card clay-flat', className)}>
      <div className="flex gap-4 bg-muted/60 px-4 py-3">
        {Array.from({ length: columns }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
          <Skeleton key={i} className={cn('h-3.5', i === 0 ? 'w-32' : 'w-16')} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
        <div key={r} className="flex items-center gap-4 border-t px-4 py-3.5">
          {Array.from({ length: columns }, (_, c) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
            <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-40' : 'w-14')} />
          ))}
        </div>
      ))}
    </Frame>
  );
}

/** A chart: its title line and the plot area, with a few faint gridlines. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <Frame className={cn('grid gap-3', className)}>
      <div className="relative h-52 overflow-hidden rounded-2xl bg-muted/50">
        {[20, 40, 60, 80].map((top) => (
          <div
            key={top}
            className="absolute inset-x-4 border-t border-dashed"
            style={{ top: `${top}%` }}
          />
        ))}
        <Skeleton className="absolute bottom-6 left-6 h-24 w-[calc(100%-3rem)] rounded-3xl opacity-60" />
      </div>
    </Frame>
  );
}

/** A list of two line rows (a name and a line under it, a figure at the end). */
export function ListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <Frame className={cn('grid gap-3', className)}>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-card p-4 clay-flat">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <Skeleton className="h-8 w-14" />
        </div>
      ))}
    </Frame>
  );
}

/** A form: label and field pairs. */
export function FormSkeleton({ fields = 3, className }: { fields?: number; className?: string }) {
  return (
    <Frame className={cn('grid gap-4', className)}>
      {Array.from({ length: fields }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders that never reorder
        <div key={i} className="grid gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-12 w-full rounded-2xl" />
        </div>
      ))}
    </Frame>
  );
}
