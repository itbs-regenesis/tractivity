'use client';

import { Download } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import { api, apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto } from '@/lib/api-schemas';
import type {
  AnomalyDto,
  BaRankDto,
  LiveDto,
  MonthlyAverageDto,
  OutletRankDto,
  OverviewDto,
  ProductRankDto,
  RegionRankDto,
  TrendPointDto,
} from '@/lib/api-schemas-dash';
import type { StockWatchDto } from '@/lib/api-schemas-field';
import { useCooldown } from '@/lib/cooldown';
import { formatDecimal, formatMonth, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { usePoll } from '@/lib/use-poll';
import { AnomalyLine } from './anomaly-line';
import { FilterBar } from './filter-bar';
import { BarList, changePct, EmptyLine, Panel, StatCard } from './panels';
import { SortableTable } from './sortable-table';
import { StatusTag } from './stock-screen';
import { filterQuery, useFilters } from './use-filters';

const TrendChart = dynamic(() => import('@/components/charts/trend-chart'), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full" />,
});
const MonthlyChart = dynamic(() => import('@/components/charts/monthly-chart'), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full" />,
});

function LivePanel() {
  const live = usePoll(() => api<LiveDto>('GET', '/analytics/live'), 15_000, []);
  return (
    <Panel
      title={t.dash.live.title}
      status={live.status}
      onRetry={live.reload}
      errorTitle={t.dash.live.loadFailed}
      action={
        live.updatedAt ? (
          <span className="num text-xs text-muted-foreground">
            {fill(t.dash.live.updated, { time: formatTime(live.updatedAt) })}
          </span>
        ) : null
      }
    >
      {live.status === 'ready' ? (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-secondary px-3 py-2">
              <p className="text-xs text-secondary-foreground">{t.dash.live.totalUnits}</p>
              <p className="num text-2xl font-bold text-secondary-foreground">
                {formatNumber(live.data.totalUnits)}
              </p>
            </div>
            <div className="rounded-xl bg-secondary px-3 py-2">
              <p className="text-xs text-secondary-foreground">{t.dash.live.totalTransactions}</p>
              <p className="num text-2xl font-bold text-secondary-foreground">
                {formatNumber(live.data.totalTransactions)}
              </p>
            </div>
          </div>
          <div className="grid gap-2">
            <h3 className="text-sm font-semibold">{t.dash.live.opened}</h3>
            {live.data.shifts.length === 0 ? (
              <EmptyLine title={t.dash.live.none} />
            ) : (
              <ul className="grid gap-1.5">
                {live.data.shifts.map((s) => (
                  <li key={s.shiftId} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{s.baName}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{s.outletName}</span>
                    </span>
                    <span className="num flex shrink-0 items-center gap-2 text-xs">
                      {fill(t.dash.live.units, { n: formatNumber(s.units) })}
                      <Badge variant={s.status === 'OPEN' ? 'secondary' : 'outline'}>
                        {s.status === 'OPEN' ? t.dash.live.open : t.dash.live.closed}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid gap-2">
            <h3 className="text-sm font-semibold">{t.dash.live.feed}</h3>
            {live.data.recent.length === 0 ? (
              <EmptyLine title={t.dash.live.feedNone} />
            ) : (
              <ul className="grid gap-1.5">
                {live.data.recent.map((r) => (
                  <li key={r.saleId} className="text-sm">
                    <span className="num mr-2 text-xs text-muted-foreground">
                      {formatTime(new Date(r.at))}
                    </span>
                    <span className="font-medium">{r.baName}</span>
                    <span className="ml-2 text-muted-foreground">{r.summary}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

/** Shops that need Guardian to restock, from the supervisors' counts: the green light for the Manager. */
function StockPanel() {
  const watch = useAsync(() => api<StockWatchDto>('GET', '/stock-visits/watch'), []);
  const urgent =
    watch.status === 'ready'
      ? watch.data.rows.filter((r) => r.status === 'RESTOCK' || r.status === 'LOW')
      : [];
  return (
    <Panel
      title={t.dash.stock.title}
      status={watch.status}
      onRetry={watch.reload}
      errorTitle={t.dash.stock.loadFailed}
      action={
        <Link
          href="/dasbor/stok-toko"
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary-text"
        >
          {t.dash.attention.openAll}
        </Link>
      }
    >
      {watch.status === 'ready' ? (
        urgent.length === 0 ? (
          <EmptyLine title={t.dash.stock.summaryAllOk} />
        ) : (
          <ul className="grid gap-3">
            {urgent.slice(0, 4).map((row) => (
              <li key={row.outletId} className="grid gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-medium">{row.outletName}</span>
                  <StatusTag status={row.status} />
                </div>
                {row.lowItems.length > 0 ? (
                  <p className="num text-xs text-muted-foreground">
                    {row.lowItems
                      .slice(0, 3)
                      .map((i) => `${i.productName}: ${i.qty}`)
                      .join(', ')}
                  </p>
                ) : null}
              </li>
            ))}
            {urgent.length > 4 ? (
              <li className="text-xs text-muted-foreground">
                {fill(t.dash.stock.moreLow, { n: urgent.length - 4 })}
              </li>
            ) : null}
          </ul>
        )
      ) : null}
    </Panel>
  );
}

function AttentionPanel() {
  const list = useAsync(
    () =>
      api<{ items: AnomalyDto[] }>('GET', '/anomalies', { query: { status: 'BARU', limit: 5 } }),
    [],
  );
  return (
    <Panel
      title={t.dash.attention.title}
      status={list.status}
      onRetry={list.reload}
      errorTitle={t.dash.attention.loadFailed}
      action={
        <Link
          href="/dasbor/perhatian"
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary-text"
        >
          {t.dash.attention.openAll}
        </Link>
      }
    >
      {list.status === 'ready' ? (
        list.data.items.length === 0 ? (
          <EmptyLine title={t.dash.attention.empty} hint={t.dash.attention.emptyHint} />
        ) : (
          <ul className="grid gap-3">
            {list.data.items.map((a) => (
              <AnomalyLine key={a.id} anomaly={a} />
            ))}
          </ul>
        )
      ) : null}
    </Panel>
  );
}

export function OverviewScreen({ today, canExport }: { today: BusinessDate; canExport: boolean }) {
  const { filters, update } = useFilters(today, 'month');
  const query = filterQuery(filters);
  const key = JSON.stringify(query);
  const { toast } = useToast();
  const cooldown = useCooldown();
  const [downloading, setDownloading] = useState(false);

  async function download(kind: string, format: 'csv' | 'xlsx') {
    setDownloading(true);
    try {
      await apiDownload(`/exports/${kind}`, { ...query, format });
    } catch (e) {
      toast({ title: describeError(e), tone: 'error' });
    } finally {
      setDownloading(false);
    }
  }
  const [grain, setGrain] = useState<'day' | 'week' | 'month'>('day');
  const [productOutlet, setProductOutlet] = useState('');

  const overview = useAsync(() => api<OverviewDto>('GET', '/analytics/overview', { query }), [key]);
  const trend = useAsync(
    () =>
      api<{ items: TrendPointDto[] }>('GET', '/analytics/trend', { query: { ...query, grain } }),
    [key, grain],
  );
  const bas = useAsync(
    () => api<{ items: BaRankDto[] }>('GET', '/analytics/ba-ranking', { query }),
    [key],
  );
  const outlets = useAsync(
    () => api<{ items: OutletRankDto[] }>('GET', '/analytics/outlet-ranking', { query }),
    [key],
  );
  const regions = useAsync(
    () => api<{ items: RegionRankDto[] }>('GET', '/analytics/region-ranking', { query }),
    [key],
  );
  const products = useAsync(
    () =>
      api<{ items: ProductRankDto[] }>('GET', '/analytics/product-ranking', {
        query: { ...query, limit: 10 },
      }),
    [key],
  );
  const outletProducts = useAsync(
    () =>
      productOutlet
        ? api<{ items: ProductRankDto[] }>('GET', '/analytics/product-ranking', {
            query: { ...query, limit: 10, forOutletId: productOutlet },
          })
        : Promise.resolve({ items: [] as ProductRankDto[] }),
    [key, productOutlet],
  );
  const monthly = useAsync(() => {
    const to = query.to ?? today;
    const start = `${Number(to.slice(0, 4)) - 1}-${to.slice(5, 7)}-01`;
    return api<{ items: MonthlyAverageDto[] }>('GET', '/analytics/monthly-average', {
      query: { ...query, from: start, to },
    });
  }, [key]);
  const outletOptions = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );

  const o = overview.status === 'ready' ? overview.data : null;
  const empty = o !== null && o.units === 0 && o.activeDays === 0;
  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.overview.title}</h1>
        {canExport ? (
          <details className="relative">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl border border-input bg-card px-4 text-sm font-medium clay-flat clay-interactive">
              <Download className="size-4" aria-hidden="true" />
              {t.dash.overview.export}
            </summary>
            <ul className="absolute right-0 z-30 mt-1 grid min-w-60 gap-1 rounded-lg border bg-popover p-2 shadow-md">
              {[
                ['ranking-ba', t.dash.overview.exportRankingBa],
                ['ranking-outlet', t.dash.overview.exportRankingOutlet],
                ['log-penjualan', t.dash.overview.exportSalesLog],
              ].map(([kind, label]) => (
                <li key={kind} className="grid gap-1">
                  <span className="px-2 pt-1 text-xs font-semibold text-muted-foreground">
                    {label}
                  </span>
                  <div className="flex gap-1">
                    {(['csv', 'xlsx'] as const).map((format) => (
                      <Button
                        key={format}
                        variant="ghost"
                        size="sm"
                        className="flex-1"
                        disabled={downloading || cooldown > 0}
                        onClick={() => void download(kind as string, format)}
                      >
                        {cooldown > 0
                          ? fill(t.common.waitSeconds, { n: cooldown })
                          : format === 'csv'
                            ? 'CSV'
                            : 'Excel'}
                      </Button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </header>

      <FilterBar filters={filters} onChange={update} defaultPreset="month" />

      <section aria-label={t.dash.overview.title} className="grid gap-4">
        {overview.status === 'loading' ? (
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2"
            role="status"
            aria-busy="true"
            aria-label={t.common.loading}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : null}
        {overview.status === 'error' ? (
          <Panel
            title={t.dash.overview.title}
            status="error"
            onRetry={overview.reload}
            errorTitle={t.dash.overview.loadFailed}
          >
            {null}
          </Panel>
        ) : null}
        {o ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
              <StatCard
                label={t.dash.overview.units}
                value={formatNumber(o.units)}
                previous={changePct(o.units, o.previous.units)}
              />
              <StatCard
                label={t.dash.overview.transactions}
                value={formatNumber(o.transactions)}
                previous={changePct(o.transactions, o.previous.transactions)}
              />
              <StatCard
                label={t.dash.overview.perTransaction}
                value={formatDecimal(o.unitsPerTransaction)}
              />
              <StatCard
                label={t.dash.overview.activeDays}
                value={formatNumber(o.activeDays)}
                previous={changePct(o.activeDays, o.previous.activeDays)}
                hint={fill(t.dash.overview.activeBas, { n: o.activeBas })}
              />
              <StatCard
                label={t.dash.overview.perActiveDay}
                value={formatDecimal(o.unitsPerActiveDay)}
              />
            </div>
            <ul
              className="flex flex-wrap items-center gap-2"
              aria-label={t.dash.overview.monthStatusLabel}
            >
              {o.months.map((m) => (
                <li key={m.month}>
                  <Badge variant={m.status === 'FINAL' ? 'default' : 'outline'}>
                    {formatMonth(m.month)}:{' '}
                    {m.status === 'FINAL'
                      ? t.dash.overview.monthFinal
                      : t.dash.overview.monthProvisional}
                  </Badge>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-6">
          <Panel
            title={t.dash.overview.trend}
            status={trend.status}
            onRetry={trend.reload}
            action={
              <fieldset className="flex gap-1">
                <legend className="sr-only">{t.dash.overview.trend}</legend>
                {(['day', 'week', 'month'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={grain === g}
                    onClick={() => setGrain(g)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-medium ${grain === g ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'}`}
                  >
                    {t.dash.overview.grain[g]}
                  </button>
                ))}
              </fieldset>
            }
          >
            {trend.status === 'ready' ? (
              empty ? (
                <EmptyLine title={t.dash.overview.empty} hint={t.dash.overview.emptyHint} />
              ) : (
                <TrendChart
                  points={trend.data.items}
                  grain={grain}
                  unitsLabel={t.dash.overview.units}
                />
              )
            ) : null}
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title={t.dash.overview.baRanking} status={bas.status} onRetry={bas.reload}>
              {bas.status === 'ready' ? (
                <BarList
                  rows={bas.data.items.slice(0, 10).map((r) => ({
                    key: r.baId,
                    label: r.baName,
                    sublabel: r.regionName,
                    value: r.units,
                  }))}
                  format={formatNumber}
                  empty={<EmptyLine title={t.dash.overview.empty} />}
                />
              ) : null}
            </Panel>
            <Panel
              title={t.dash.overview.outletRanking}
              status={outlets.status}
              onRetry={outlets.reload}
            >
              {outlets.status === 'ready' ? (
                <BarList
                  rows={outlets.data.items.slice(0, 10).map((r) => ({
                    key: r.outletId,
                    label: r.outletName,
                    sublabel: r.regionName,
                    value: r.units,
                  }))}
                  format={formatNumber}
                  empty={<EmptyLine title={t.dash.overview.empty} />}
                />
              ) : null}
            </Panel>
            <Panel
              title={t.dash.overview.topProducts}
              status={products.status}
              onRetry={products.reload}
            >
              {products.status === 'ready' ? (
                <BarList
                  rows={products.data.items.map((r) => ({
                    key: r.productId,
                    label: r.productName,
                    sublabel: r.range,
                    value: r.units,
                  }))}
                  format={formatNumber}
                  empty={<EmptyLine title={t.dash.overview.empty} />}
                />
              ) : null}
            </Panel>
            <Panel
              title={t.dash.overview.topProductsOutlet}
              status={outletProducts.status}
              onRetry={outletProducts.reload}
              action={
                <NativeSelect
                  aria-label={t.dash.overview.pickOutlet}
                  value={productOutlet}
                  onChange={(e) => setProductOutlet(e.target.value)}
                  className="h-10 w-48 text-sm"
                >
                  <option value="">{t.dash.overview.pickOutlet}</option>
                  {outletOptions.status === 'ready' &&
                    outletOptions.data.items.map((outlet) => (
                      <option key={outlet.id} value={outlet.id}>
                        {outlet.name}
                      </option>
                    ))}
                </NativeSelect>
              }
            >
              {outletProducts.status === 'ready' ? (
                productOutlet ? (
                  <BarList
                    rows={outletProducts.data.items.map((r) => ({
                      key: r.productId,
                      label: r.productName,
                      sublabel: r.range,
                      value: r.units,
                    }))}
                    format={formatNumber}
                    empty={<EmptyLine title={t.dash.overview.empty} />}
                  />
                ) : (
                  <EmptyLine title={t.dash.overview.noOutletPicked} />
                )
              ) : null}
            </Panel>
          </div>

          <Panel
            title={t.dash.overview.monthlyAverage}
            status={monthly.status}
            onRetry={monthly.reload}
          >
            {monthly.status === 'ready' ? (
              <MonthlyChart points={monthly.data.items} label={t.dash.overview.perActiveDay} />
            ) : null}
          </Panel>

          <Panel
            title={t.dash.overview.regionRanking}
            status={regions.status}
            onRetry={regions.reload}
          >
            {regions.status === 'ready' ? (
              <SortableTable
                caption={t.dash.overview.regionRanking}
                rows={regions.data.items}
                rowKey={(r) => r.regionId}
                initialSort={{ key: 'units', direction: 'desc' }}
                empty={<EmptyLine title={t.dash.overview.empty} />}
                columns={[
                  {
                    key: 'region',
                    header: t.dash.overview.region,
                    sortValue: (r) => r.regionName,
                    cell: (r) => r.regionName,
                  },
                  {
                    key: 'units',
                    header: t.dash.overview.unitsShort,
                    align: 'right',
                    sortValue: (r) => r.units,
                    cell: (r) => formatNumber(r.units),
                  },
                  {
                    key: 'tx',
                    header: t.dash.overview.transactions,
                    align: 'right',
                    sortValue: (r) => r.transactions,
                    cell: (r) => formatNumber(r.transactions),
                  },
                  {
                    key: 'bas',
                    header: t.dash.overview.ba,
                    align: 'right',
                    sortValue: (r) => r.activeBas,
                    cell: (r) => formatNumber(r.activeBas),
                  },
                ]}
              />
            ) : null}
          </Panel>
        </div>

        <div className="grid content-start gap-6">
          <LivePanel />
          <StockPanel />
          <AttentionPanel />
        </div>
      </div>
    </div>
  );
}
