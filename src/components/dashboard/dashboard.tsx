'use client';

import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { HBars, TrendChart } from '@/components/charts/charts';
import { paceTone } from '@/components/home/progress-ring';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import type {
  AnomalyDto,
  LiveDto,
  OverviewDto,
  RestockSuggestionsDto,
} from '@/lib/api-schemas-analytics';
import type { TargetRowDto } from '@/lib/api-schemas-targets';
import { formatDateTime, formatNumber, formatPercent, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { FilterBar, useFilters } from './filters';

const REFRESH_MS = 60_000;
const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** Whole percent change from `before` to `now`, or null when there is nothing to compare. */
function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.trunc(((now - before) * 100) / before);
}

function Delta({
  now,
  before,
  inverse = false,
}: {
  now: number;
  before: number;
  inverse?: boolean;
}) {
  const pct = change(now, before);
  if (pct === null)
    return <span className="text-xs text-muted-foreground">{t.dash.kpi.noCompare}</span>;
  const good = inverse ? pct <= 0 : pct >= 0;
  return (
    <span className={cn('text-xs font-medium tabular-nums', good ? 'text-success' : 'text-danger')}>
      {pct > 0 ? '+' : ''}
      {formatNumber(pct)}% {t.dash.kpi.vsPrevious}
    </span>
  );
}

/** The supervisor dashboard (3.2.1, 8.4): KPIs against the period before, trend, people, stock. */
export function Dashboard() {
  const state = useFilters('d7');
  const { filters } = state;
  const query = {
    from: filters.from,
    to: filters.to,
    outletId: filters.outletId,
    userId: filters.userId,
  };
  const overview = useAsync(
    () => api<OverviewDto>('GET', '/analytics/overview', { query }),
    [filters.from, filters.to, filters.outletId, filters.userId],
  );
  const live = useAsync(() => api<LiveDto>('GET', '/analytics/live'), []);
  const targets = useAsync(() => api<{ rows: TargetRowDto[] }>('GET', '/targets'), []);
  const restock = useAsync(
    () =>
      api<RestockSuggestionsDto>('GET', '/analytics/restock', {
        query: { outletId: filters.outletId },
      }),
    [filters.outletId],
  );

  const reloadLive = live.reload;
  const reloadOverview = overview.reload;
  const refresh = useCallback(() => {
    reloadLive();
    reloadOverview();
  }, [reloadLive, reloadOverview]);

  // the panels about people and activity are live: check again every minute
  useEffect(() => {
    const timer = setInterval(() => reloadLive(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [reloadLive]);

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.title}</h1>
        <Button type="button" variant="outline" onClick={refresh}>
          <RefreshCw aria-hidden="true" />
          {t.dash.refresh}
        </Button>
      </div>
      <FilterBar state={state} />

      {overview.status === 'error' ? (
        <ErrorState title={t.dash.loadFailed} onRetry={overview.reload} />
      ) : overview.status === 'loading' || !overview.data ? (
        <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-52 rounded-xl" />
        </div>
      ) : (
        <>
          <Kpis data={overview.data} />
          <Panel title={t.dash.trend}>
            <TrendChart
              ariaLabel={t.dash.trend}
              formatValue={formatRupiah}
              points={overview.data.trend.map((p) => ({
                label: p.date.slice(5),
                title: p.date,
                value: Math.max(0, p.netRevenue),
              }))}
            />
          </Panel>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Panel title={t.dash.leaderboard}>
              {overview.data.leaderboard.length === 0 ? (
                <Empty text={t.dash.noSales} />
              ) : (
                <HBars
                  rows={overview.data.leaderboard.map((r) => ({
                    key: r.userId,
                    label: r.name,
                    value: Math.max(0, r.netRevenue),
                    display: `${formatRupiah(r.netRevenue)} · ${formatNumber(r.units)} pcs`,
                  }))}
                />
              )}
            </Panel>
            <Panel title={t.dash.attainment}>
              <Attainment rows={targets.data?.rows ?? []} loading={targets.status === 'loading'} />
            </Panel>
            <Panel title={t.dash.topSkus}>
              <SkuList rows={overview.data.topSkus} />
            </Panel>
            <Panel title={t.dash.bottomSkus}>
              <SkuList rows={overview.data.bottomSkus} />
            </Panel>
          </div>
        </>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel title={t.dash.positions}>
          {live.data ? (
            <Positions rows={live.data.positions} />
          ) : (
            <Skeleton className="h-32 rounded-lg" />
          )}
        </Panel>
        <Panel title={t.dash.anomalies}>
          {live.data ? (
            <Anomalies rows={live.data.anomalies} />
          ) : (
            <Skeleton className="h-32 rounded-lg" />
          )}
        </Panel>
        <Panel title={t.dash.feed}>
          {live.data ? <Feed rows={live.data.feed} /> : <Skeleton className="h-32 rounded-lg" />}
        </Panel>
        <Panel title={t.dash.lowStock}>
          {restock.data ? (
            <LowStock data={restock.data} />
          ) : (
            <Skeleton className="h-32 rounded-lg" />
          )}
        </Panel>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="text-sm text-muted-foreground">{text}</p>
);

function Kpis({ data }: { data: OverviewDto }) {
  const c = data.current;
  const p = data.previous;
  const cards = [
    {
      key: 'net',
      label: t.dash.kpi.net,
      value: formatRupiah(c.netRevenue),
      now: c.netRevenue,
      before: p.netRevenue,
    },
    {
      key: 'units',
      label: t.dash.kpi.units,
      value: `${formatNumber(c.units)} pcs`,
      now: c.units,
      before: p.units,
    },
    {
      key: 'orders',
      label: t.dash.kpi.orders,
      value: formatNumber(c.orders),
      now: c.orders,
      before: p.orders,
    },
    {
      key: 'basket',
      label: t.dash.kpi.basket,
      value: formatRupiah(c.averageBasket),
      now: c.averageBasket,
      before: p.averageBasket,
    },
    {
      key: 'discount',
      label: t.dash.kpi.discount,
      value: formatPercent(c.discountBps),
      now: c.discountBps,
      before: p.discountBps,
      inverse: true,
    },
  ];
  return (
    <section
      aria-label={t.dash.kpi.title}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
    >
      {cards.map((card) => (
        <div key={card.key} className="grid gap-1 rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">{card.label}</p>
          <p className="text-2xl font-bold tabular-nums" data-testid={`kpi-${card.key}`}>
            {card.value}
          </p>
          <Delta now={card.now} before={card.before} inverse={card.inverse ?? false} />
        </div>
      ))}
    </section>
  );
}

function SkuList({ rows }: { rows: OverviewDto['topSkus'] }) {
  if (rows.length === 0) return <Empty text={t.dash.noSales} />;
  return (
    <ol className="grid grid-cols-1 gap-2">
      {rows.map((r) => (
        <li key={r.productId} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">
            <span className="font-medium">{r.name}</span>{' '}
            <span className="text-muted-foreground">{r.skuCode}</span>
          </span>
          <span className="shrink-0 tabular-nums">{formatNumber(r.units)} pcs</span>
        </li>
      ))}
    </ol>
  );
}

function Attainment({ rows, loading }: { rows: TargetRowDto[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-32 rounded-lg" />;
  if (rows.length === 0) return <Empty text={t.dash.noSales} />;
  return (
    <ul className="grid grid-cols-1 gap-3">
      {rows.map((r) => {
        const tone = paceTone(r.revenue.pace.status);
        const pct = Math.floor(r.revenue.pace.attainmentBps / 100);
        return (
          <li key={r.userId} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{r.fullName}</span>
              <span className="shrink-0 tabular-nums">
                {r.set ? (
                  <>
                    {formatNumber(pct)}%{' '}
                    <span className={cn('rounded-full px-2 py-0.5 text-xs', tone.badge)}>
                      {t.home.pace[r.revenue.pace.status]}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">{t.dash.noTarget}</span>
                )}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={`${r.fullName}: ${r.set ? `${pct}%` : t.dash.noTarget}`}
            >
              <div className={cn('h-full', tone.bar)} style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Positions({ rows }: { rows: LiveDto['positions'] }) {
  return (
    <ul className="grid grid-cols-1 gap-2">
      {rows.map((p) => (
        <li
          key={p.userId}
          className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"
        >
          <span className="font-medium">{p.name}</span>
          <span className={cn('text-muted-foreground', p.idle && 'text-warning')}>
            {p.outletName
              ? `${p.outletName}${p.since ? ` · ${fill(t.dash.since, { time: formatDateTime(new Date(p.since)) })}` : ''}`
              : t.dash.notWorking}
            {p.lastActivityAt
              ? ` · ${fill(t.dash.lastActive, { time: formatDateTime(new Date(p.lastActivityAt)) })}`
              : ''}
            {p.idle ? ` · ${t.dash.idle}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function anomalyText(a: AnomalyDto): string {
  const money = formatRupiah;
  switch (a.kind) {
    case 'high_discount':
      return fill(t.anomaly.high_discount, {
        value: formatNumber(Math.floor(a.value / 100)),
        baseline: formatNumber(Math.floor((a.baseline ?? 0) / 100)),
      });
    case 'large_basket':
      return fill(t.anomaly.large_basket, {
        name: a.subjectName,
        value: money(a.value),
        baseline: money(a.baseline ?? 0),
      });
    case 'repeated_voids':
      return fill(t.anomaly.repeated_voids, { value: a.value });
    case 'inactive_ba':
      return a.value >= 999
        ? t.anomaly.inactive_never
        : fill(t.anomaly.inactive_ba, { value: a.value });
    case 'large_adjustment':
      return fill(t.anomaly.large_adjustment, { value: a.value });
    case 'outlet_not_initialized':
      return t.anomaly.outlet_not_initialized;
  }
}

function Anomalies({ rows }: { rows: AnomalyDto[] }) {
  if (rows.length === 0) return <Empty text={t.dash.noAnomalies} />;
  return (
    <ul className="grid grid-cols-1 gap-2">
      {rows.map((a) => (
        <li
          key={`${a.kind}-${a.subjectId}`}
          className="rounded-lg bg-warning-soft px-3 py-2 text-sm"
        >
          <p className="font-semibold">
            {t.anomaly.kinds[a.kind]}: {a.kind === 'large_basket' ? a.subjectName : a.subjectName}
          </p>
          <p className="text-muted-foreground">{anomalyText(a)}</p>
        </li>
      ))}
    </ul>
  );
}

function Feed({ rows }: { rows: LiveDto['feed'] }) {
  if (rows.length === 0) return <Empty text={t.dash.noSales} />;
  return (
    <ul className="grid grid-cols-1 gap-2">
      {rows.map((e) => (
        <li
          key={`${e.at}-${e.title}`}
          className="flex items-baseline justify-between gap-3 text-sm"
        >
          <span className="min-w-0">
            <span className={cn('font-medium', e.kind === 'void' && 'text-danger')}>{e.title}</span>
            <span className="block truncate text-muted-foreground">
              {e.detail} · {formatDateTime(new Date(e.at))}
            </span>
          </span>
          {e.amount !== null && (
            <span className="shrink-0 tabular-nums">{formatRupiah(e.amount)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function LowStock({ data }: { data: RestockSuggestionsDto }) {
  if (data.items.length === 0) return <Empty text={t.dash.noLowStock} />;
  return (
    <ul className="grid grid-cols-1 gap-2">
      {data.items.slice(0, 8).map((i) => (
        <li
          key={`${i.outletId}-${i.productId}`}
          className="flex items-baseline justify-between gap-3 text-sm"
        >
          <span className="min-w-0 truncate">
            <span className="font-medium">{i.name}</span>{' '}
            <span className="text-muted-foreground">{i.outletName}</span>
          </span>
          <span className={cn('shrink-0 tabular-nums', i.onHand < 1 && 'text-danger')}>
            {formatNumber(i.onHand)} pcs
          </span>
        </li>
      ))}
    </ul>
  );
}
