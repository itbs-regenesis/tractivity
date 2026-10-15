'use client';

import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { HBars } from '@/components/charts/charts';
import { FilterBar, useFilters } from '@/components/dashboard/filters';
import { ListShell } from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api-client';
import type {
  BreakdownDto,
  BreakdownRowDto,
  HeatmapDto,
  PromoPerformanceDto,
} from '@/lib/api-schemas-analytics';
import { formatNumber, formatPercent, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

type Tab = 'outlet' | 'ba' | 'sku' | 'promo' | 'time';

/** Download links for the current period. A plain GET with the session cookie. */
export function ExportButtons({
  kind,
  params,
}: {
  kind: 'sales' | 'ledger' | 'targets' | 'promotions';
  params: Record<string, string | undefined>;
}) {
  const link = (format: 'csv' | 'xlsx') => {
    const search = new URLSearchParams({ format });
    for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
    return `/api/v1/exports/${kind}?${search.toString()}`;
  };
  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="outline" size="sm">
        <a href={link('csv')} download>
          <Download aria-hidden="true" />
          {t.analytics.csv}
        </a>
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={link('xlsx')} download>
          <Download aria-hidden="true" />
          {t.analytics.xlsx}
        </a>
      </Button>
    </div>
  );
}

type SortKey =
  | 'label'
  | 'orders'
  | 'gross'
  | 'discount'
  | 'refunds'
  | 'net'
  | 'units'
  | 'onHandEnd'
  | 'sellThroughBps'
  | 'coverTenths';

export function AnalyticsScreen() {
  const state = useFilters('d30');
  const { filters } = state;
  const [tab, setTab] = useState<Tab>('outlet');

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.analytics.title}</h1>
        <ExportButtons
          kind={tab === 'promo' ? 'promotions' : 'sales'}
          params={{ from: filters.from, to: filters.to, outletId: filters.outletId }}
        />
      </div>
      <FilterBar state={state} withUser={tab !== 'outlet' && tab !== 'promo'} />
      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList className="flex-wrap">
          {(['outlet', 'ba', 'sku', 'promo', 'time'] as const).map((key) => (
            <TabsTrigger key={key} value={key}>
              {t.analytics.tabs[key]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="outlet">
          <Breakdown dimension="outlet" filters={filters} />
        </TabsContent>
        <TabsContent value="ba">
          <Breakdown dimension="ba" filters={filters} />
        </TabsContent>
        <TabsContent value="sku">
          <Breakdown dimension="sku" filters={filters} />
        </TabsContent>
        <TabsContent value="promo">
          <Promotions filters={filters} />
        </TabsContent>
        <TabsContent value="time">
          <Heatmap filters={filters} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

type Query = { from: string; to: string; outletId: string | undefined; userId: string | undefined };

function Breakdown({ dimension, filters }: { dimension: 'outlet' | 'ba' | 'sku'; filters: Query }) {
  const state = useAsync(
    () => api<BreakdownDto>('GET', '/analytics/breakdown', { query: { ...filters, dimension } }),
    [dimension, filters.from, filters.to, filters.outletId, filters.userId],
  );
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'net', desc: true });

  const rows = useMemo(() => {
    const list = [...(state.data?.rows ?? [])];
    list.sort((a, b) => {
      const av = sort.key === 'label' ? a.label : (a[sort.key] ?? -1);
      const bv = sort.key === 'label' ? b.label : (b[sort.key] ?? -1);
      const order = av < bv ? -1 : av > bv ? 1 : 0;
      return sort.desc ? -order : order;
    });
    return list;
  }, [state.data, sort]);

  const showStock = dimension !== 'ba';
  const columns: Array<{ key: SortKey; label: string; show: boolean }> = [
    { key: 'label', label: t.analytics.columns.name, show: true },
    { key: 'orders', label: t.analytics.columns.orders, show: true },
    { key: 'gross', label: t.analytics.columns.gross, show: true },
    { key: 'discount', label: t.analytics.columns.discount, show: true },
    { key: 'refunds', label: t.analytics.columns.refunds, show: true },
    { key: 'net', label: t.analytics.columns.net, show: true },
    { key: 'units', label: t.analytics.columns.units, show: true },
    { key: 'onHandEnd', label: t.analytics.columns.onHand, show: showStock },
    { key: 'sellThroughBps', label: t.analytics.columns.sellThrough, show: showStock },
    { key: 'coverTenths', label: t.analytics.columns.cover, show: dimension === 'sku' },
  ];

  return (
    <ListShell
      status={state.status}
      onRetry={state.reload}
      isEmpty={state.status === 'ready' && rows.length === 0}
      searching={false}
    >
      <div className="grid grid-cols-1 gap-4">
        <HBars
          rows={rows.slice(0, 8).map((r) => ({
            key: r.key,
            label: r.label,
            sublabel: r.sublabel,
            value: Math.max(0, r.net),
            display: formatRupiah(r.net),
          }))}
        />
        <ScrollRegion className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[40rem] text-sm tabular-nums">
            <thead className="bg-muted/50 text-left">
              <tr>
                {columns
                  .filter((c) => c.show)
                  .map((c) => (
                    <th key={c.key} scope="col" className="px-3 py-2 font-medium">
                      <button
                        type="button"
                        className="inline-flex min-h-8 items-center gap-1"
                        aria-label={`${t.analytics.sortBy} ${c.label}`}
                        onClick={() =>
                          setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : true }))
                        }
                      >
                        {c.label}
                        {sort.key === c.key && (
                          <span aria-hidden="true">{sort.desc ? '↓' : '↑'}</span>
                        )}
                      </button>
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Row key={r.key} row={r} showStock={showStock} sku={dimension === 'sku'} />
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </div>
    </ListShell>
  );
}

function Row({ row, showStock, sku }: { row: BreakdownRowDto; showStock: boolean; sku: boolean }) {
  return (
    <tr className="border-t">
      <th scope="row" className="px-3 py-2 text-left font-medium">
        {row.label}
        {row.sublabel ? <span className="text-muted-foreground"> · {row.sublabel}</span> : null}
      </th>
      <td className="px-3 py-2">{formatNumber(row.orders)}</td>
      <td className="px-3 py-2">{formatRupiah(row.gross)}</td>
      <td className="px-3 py-2">{formatRupiah(row.discount)}</td>
      <td className="px-3 py-2">{formatRupiah(row.refunds)}</td>
      <td className="px-3 py-2 font-semibold">{formatRupiah(row.net)}</td>
      <td className="px-3 py-2">{formatNumber(row.units)}</td>
      {showStock && <td className="px-3 py-2">{formatNumber(row.onHandEnd ?? 0)}</td>}
      {showStock && <td className="px-3 py-2">{formatPercent(row.sellThroughBps ?? 0)}</td>}
      {sku && (
        <td className="px-3 py-2">
          {row.coverTenths === null
            ? t.analytics.infinite
            : `${formatNumber(Math.trunc(row.coverTenths / 10))},${row.coverTenths % 10}`}
        </td>
      )}
    </tr>
  );
}

function Promotions({ filters }: { filters: Query }) {
  const state = useAsync(
    () =>
      api<PromoPerformanceDto>('GET', '/analytics/promotions', {
        query: { ...filters, userId: undefined },
      }),
    [filters.from, filters.to, filters.outletId],
  );
  const rows = state.data?.rows.filter((r) => r.uses > 0 || r.status === 'active') ?? [];
  return (
    <ListShell
      status={state.status}
      onRetry={state.reload}
      isEmpty={state.status === 'ready' && rows.length === 0}
      searching={false}
    >
      <ScrollRegion className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[40rem] text-sm tabular-nums">
          <thead className="bg-muted/50 text-left">
            <tr>
              {[
                t.analytics.promo.name,
                t.analytics.promo.uses,
                t.analytics.promo.discount,
                t.analytics.promo.revenue,
                t.analytics.promo.units,
                t.analytics.promo.previous,
              ].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.promotionId} className="border-t">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {r.name}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t.promoAdmin.types[r.type as keyof typeof t.promoAdmin.types] ?? r.type} ·{' '}
                    {t.promoAdmin.status[r.status as keyof typeof t.promoAdmin.status] ?? r.status}
                  </span>
                </th>
                <td className="px-3 py-2">{formatNumber(r.uses)}</td>
                <td className="px-3 py-2">{formatRupiah(r.discountGiven)}</td>
                <td className="px-3 py-2">{formatRupiah(r.revenueOfOrders)}</td>
                <td className="px-3 py-2">{formatNumber(r.promotedUnits)}</td>
                <td className="px-3 py-2">{formatNumber(r.previousPromotedUnits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </ListShell>
  );
}

function Heatmap({ filters }: { filters: Query }) {
  const state = useAsync(
    () => api<HeatmapDto>('GET', '/analytics/heatmap', { query: filters }),
    [filters.from, filters.to, filters.outletId, filters.userId],
  );
  const cells = state.data?.cells ?? [];
  const max = Math.max(1, ...cells.map((c) => c.orders));
  const get = (weekday: number, hour: number) =>
    cells.find((c) => c.weekday === weekday && c.hour === hour);
  const hours = Array.from({ length: 14 }, (_, i) => i + 8); // 08:00 to 21:00

  return (
    <ListShell
      status={state.status}
      onRetry={state.reload}
      isEmpty={state.status === 'ready' && cells.length === 0}
      searching={false}
    >
      <div className="grid grid-cols-1 gap-2">
        <h2 className="font-semibold">{t.analytics.heatmapTitle}</h2>
        <ScrollRegion className="overflow-x-auto">
          <table className="border-separate border-spacing-1 text-xs tabular-nums">
            <caption className="sr-only">{t.analytics.heatmapTitle}</caption>
            <thead>
              <tr>
                <th scope="col" className="px-1 text-left font-medium" />
                {hours.map((h) => (
                  <th key={h} scope="col" className="px-1 font-medium">
                    {String(h).padStart(2, '0')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.analytics.weekdays.map((name, index) => (
                <tr key={name}>
                  <th scope="row" className="pr-2 text-left font-medium">
                    {name}
                  </th>
                  {hours.map((h) => {
                    const cell = get(index + 1, h);
                    const level = cell ? Math.ceil((cell.orders * 4) / max) : 0;
                    return (
                      <td
                        key={h}
                        title={`${name} ${String(h).padStart(2, '0')}.00: ${cell?.orders ?? 0} nota, ${formatRupiah(cell?.net ?? 0)}`}
                        className={cn(
                          'size-9 rounded text-center',
                          level === 0 && 'bg-muted text-muted-foreground',
                          level === 1 && 'bg-primary/20',
                          level === 2 && 'bg-primary/40',
                          level === 3 && 'bg-primary/60 text-primary-foreground',
                          level >= 4 && 'bg-primary text-primary-foreground',
                        )}
                      >
                        {cell?.orders ?? ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="text-xs text-muted-foreground">{t.analytics.heatmapNote}</p>
      </div>
    </ListShell>
  );
}
