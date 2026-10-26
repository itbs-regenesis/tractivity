'use client';

import { Target } from 'lucide-react';
import { KpiItemCard, ScoreHeader } from '@/components/kpi/kpi-progress';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import type { EvalGroupDto, PerformanceDto } from '@/lib/api-schemas-kpi';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

function Group({ title, group }: { title: string; group: EvalGroupDto }) {
  return (
    <section className="grid gap-3" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {group.items.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
          {t.ba.perf.none}
        </p>
      ) : (
        <>
          <ScoreHeader group={group} title={t.ba.perf.score} />
          <div className="grid gap-3 md:grid-cols-2">
            {group.items.map((item) => (
              <KpiItemCard
                key={`${item.seriesId}-${item.outletId ?? ''}-${item.windowStart}`}
                item={item}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** The BA's own progress cards. Only their own figures: no ranking, no names of other BAs. */
export function PerformanceScreen() {
  const { status, data, reload } = useAsync(() => api<PerformanceDto>('GET', '/performance'), []);

  if (status === 'loading') {
    return (
      <div className="grid gap-4" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error') return <ErrorState title={t.ba.perf.loadFailed} onRetry={reload} />;

  const empty =
    data.daily.items.length +
      data.weekly.items.length +
      data.monthly.items.length +
      data.ranges.items.length ===
    0;
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.ba.perf.title}</h1>
        <p className="text-sm text-muted-foreground">{t.ba.perf.scoreHint}</p>
      </header>
      {empty ? (
        <EmptyState icon={Target} title={t.ba.perf.none} body={t.ba.perf.noneHint} />
      ) : (
        <>
          <Group title={t.ba.perf.today} group={data.daily} />
          <Group title={t.ba.perf.week} group={data.weekly} />
          <Group title={t.ba.perf.month} group={data.monthly} />
          {data.ranges.items.length > 0 ? (
            <Group title={t.ba.perf.range} group={data.ranges} />
          ) : null}
        </>
      )}
    </div>
  );
}
