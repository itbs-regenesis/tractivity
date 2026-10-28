import { Skeleton } from '@/components/ui/skeleton';
import { id } from '@/lib/i18n/id';

/**
 * What a route shows while its page is being prepared on the server: a heading and a few cards, as
 * tall as the real thing so the page does not jump when the content arrives.
 */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="grid gap-4" role="status" aria-busy="true" aria-label={id.common.loading}>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-80 max-w-full" />
      {Array.from({ length: cards }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
        <Skeleton key={i} className="h-28 w-full rounded-[var(--radius-card)]" />
      ))}
    </div>
  );
}
