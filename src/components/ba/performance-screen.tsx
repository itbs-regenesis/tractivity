'use client';

import { Target } from 'lucide-react';
import { useState } from 'react';
import { DaAnalytics } from '@/components/analytics/da-analytics';
import { KpiRow, ScoreHero } from '@/components/kpi/kpi-rows';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import type { EvalGroupDto, PerformanceDto } from '@/lib/api-schemas-kpi';
import { id as t } from '@/lib/i18n/id';
import { idAnalytics as a } from '@/lib/i18n/id-analytics';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

type Key = 'daily' | 'weekly' | 'monthly' | 'ranges';

/**
 * The DA's own progress: one period at a time (today, this week, this month, a special range), the
 * combined score first and large, then every KPI of that period as a compact row. Only their own
 * figures: no ranking, no names of other DA.
 */
export function PerformanceScreen() {
  const { status, data, reload } = useAsync(() => api<PerformanceDto>('GET', '/performance'), []);
  const [picked, setPicked] = useState<Key | null>(null);

  if (status === 'loading') {
    return (
      <div className="grid gap-4" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-12 w-full rounded-full" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error') return <ErrorState title={t.ba.perf.loadFailed} onRetry={reload} />;

  const groups: Array<{ key: Key; label: string; group: EvalGroupDto }> = [
    { key: 'daily', label: t.ba.perf.today, group: data.daily },
    { key: 'weekly', label: t.ba.perf.week, group: data.weekly },
    { key: 'monthly', label: t.ba.perf.month, group: data.monthly },
    ...(data.ranges.items.length > 0
      ? [{ key: 'ranges' as const, label: t.ba.perf.range, group: data.ranges }]
      : []),
  ];
  const empty = groups.every((g) => g.group.items.length === 0);
  // today's cards unless only another period has a target (a monthly one, for instance)
  const current =
    groups.find((g) => g.key === picked) ??
    groups.find((g) => g.group.items.length > 0) ??
    groups[0];

  return (
    <div className="grid gap-5">
      <PageHeader title={t.ba.perf.title} />
      {empty ? (
        <EmptyState icon={Target} title={t.ba.perf.none} body={t.ba.perf.noneHint} />
      ) : (
        <>
          <fieldset className="-mx-4 m-0 flex gap-2 overflow-x-auto border-0 px-4 pb-1">
            <legend className="sr-only">{t.ba.perf.title}</legend>
            {groups.map(({ key, label, group }) => (
              <button
                key={key}
                type="button"
                aria-pressed={current?.key === key}
                onClick={() => setPicked(key)}
                className={cn(
                  'min-h-12 shrink-0 rounded-full border px-5 text-sm font-semibold',
                  current?.key === key
                    ? 'border-primary bg-primary text-primary-foreground clay-flat'
                    : 'border-border bg-card text-foreground',
                )}
              >
                {label}
                {group.items.length > 0 ? (
                  <span className="num ml-2 text-xs font-medium opacity-80">
                    {group.items.length}
                  </span>
                ) : null}
              </button>
            ))}
          </fieldset>

          {current ? (
            <div key={current.key} className="grid gap-5 rise-list">
              {current.group.items.length === 0 ? (
                <p className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                  {t.ba.perf.none}
                </p>
              ) : (
                <>
                  <ScoreHero
                    group={current.group}
                    thresholds={data.thresholds}
                    title={t.ba.perf.score}
                  />
                  <section className="rounded-[var(--radius-card)] bg-card p-5 clay-flat">
                    <ul className="divide-y divide-border">
                      {current.group.items.map((item) => (
                        <KpiRow
                          key={`${item.seriesId}-${item.outletId ?? ''}-${item.windowStart}`}
                          item={item}
                        />
                      ))}
                    </ul>
                  </section>
                </>
              )}
            </div>
          ) : null}
        </>
      )}
      <section aria-labelledby="perf-analysis" className="grid min-w-0 gap-3">
        <h2 id="perf-analysis" className="text-lg font-semibold">
          {a.daTitle}
        </h2>
        <DaAnalytics
          path="/performance/analytics"
          today={data.businessDate as BusinessDate}
          download={{ path: '/performance/analytics/export' }}
        />
      </section>
    </div>
  );
}
