'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { ChartSkeleton } from '@/components/states/skeletons';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import type { RegionDto } from '@/lib/api-schemas';
import type { InsightsDto } from '@/lib/api-schemas-ops';
import { formatDecimal, formatMonth, formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { BarList, EmptyLine, Panel, StatCard } from './panels';
import { SortableTable } from './sortable-table';

const ScoreChart = dynamic(() => import('@/components/charts/score-chart'), {
  ssr: false,
  loading: () => <ChartSkeleton />,
});

const n = t.admin.insights;
const percent = (value: number | null) => (value === null ? '-' : `${formatDecimal(value)}%`);
const MONTH_CHOICES = [3, 6, 12, 24];

type StoreRow = InsightsDto['scorecard']['stores'][number];

function DeltaText({ row }: { row: StoreRow }) {
  if (row.delta === null) return <span className="text-muted-foreground">{n.stores.first}</span>;
  if (row.delta > 0) {
    return (
      <span className="font-semibold text-success">
        {fill(n.stores.up, { n: formatDecimal(row.delta) })}
      </span>
    );
  }
  if (row.delta < 0) {
    return (
      <span className="font-semibold text-danger">
        {fill(n.stores.down, { n: formatDecimal(Math.abs(row.delta)) })}
      </span>
    );
  }
  return <span className="text-muted-foreground">{n.stores.same}</span>;
}

/**
 * Insights for the supervisor, Manager and Superadmin (Revision 6): the scorecard trend with a
 * region to compare, the questions that fail most, stores that rose or fell, competitor activity
 * by brand, type and month, the traffic funnel and the health of the visit plan. All of it is
 * computed from records that already exist; nothing here changes data.
 */
export function InsightsScreen() {
  const [regionId, setRegionId] = useState('');
  const [months, setMonths] = useState(6);
  const [compareId, setCompareId] = useState('');
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const data = useAsync(
    () =>
      api<InsightsDto>('GET', '/insights', { query: { months, ...(regionId && { regionId }) } }),
    [regionId, months],
  );
  const regionList = regions.status === 'ready' ? regions.data.items : [];
  const d = data.status === 'ready' ? data.data : null;

  const compare = d?.scorecard.byRegion.find((r) => r.regionId === compareId) ?? null;
  const chartRows =
    d?.scorecard.byMonth.map((p, i) => ({
      name: formatMonth(p.month),
      overall: p.averagePercent,
      compare: compare?.points[i]?.averagePercent ?? null,
    })) ?? [];
  const hasScores = chartRows.some((r) => r.overall !== null);
  const latestMonth = [...(d?.scorecard.byMonth ?? [])]
    .reverse()
    .find((m) => m.averagePercent !== null);
  const totalCards = d?.scorecard.byMonth.reduce((sum, m) => sum + m.cards, 0) ?? 0;
  const attention = d ? d.visits.stores - d.visits.healthy : 0;
  const questions = d?.scorecard.questions ?? [];
  const stores = d?.scorecard.stores ?? [];

  return (
    <div className="grid gap-6">
      <PageHeader title={n.title} description={n.subtitle} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {n.region}
          <NativeSelect
            value={regionId}
            onChange={(e) => {
              setRegionId(e.target.value);
              setCompareId('');
            }}
          >
            <option value="">{n.allRegions}</option>
            {regionList.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {n.period}
          <NativeSelect value={String(months)} onChange={(e) => setMonths(Number(e.target.value))}>
            {MONTH_CHOICES.map((m) => (
              <option key={m} value={m}>
                {fill(n.months, { n: m })}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {n.compare}
          <NativeSelect value={compareId} onChange={(e) => setCompareId(e.target.value)}>
            <option value="">{n.noCompare}</option>
            {(d?.scorecard.byRegion ?? []).map((r) => (
              <option key={r.regionId} value={r.regionId}>
                {r.regionName}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={n.stats.avg} value={percent(latestMonth?.averagePercent ?? null)} />
        <StatCard label={n.stats.cards} value={formatNumber(totalCards)} />
        <StatCard label={n.stats.stores} value={formatNumber(stores.length)} />
        <StatCard label={n.stats.attention} value={formatNumber(attention)} />
      </div>

      <Panel
        title={n.score.title}
        status={data.status}
        onRetry={data.reload}
        errorTitle={n.loadFailed}
        skeleton="chart"
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{n.score.hint}</p>
          {hasScores ? (
            <ScoreChart
              rows={chartRows}
              label={n.score.chart}
              overallLabel={n.score.all}
              compareLabel={compare ? compare.regionName : null}
            />
          ) : (
            <EmptyLine title={n.score.empty} />
          )}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title={n.regions.title}
          status={data.status}
          onRetry={data.reload}
          errorTitle={n.loadFailed}
          skeleton="bars"
        >
          <BarList
            rows={(d?.scorecard.byRegion ?? [])
              .filter((r) => r.latestPercent !== null)
              .sort((a, b) => (b.latestPercent ?? 0) - (a.latestPercent ?? 0))
              .map((r) => ({ key: r.regionId, label: r.regionName, value: r.latestPercent ?? 0 }))}
            format={(v) => `${formatDecimal(v)}%`}
            empty={<EmptyLine title={n.regions.empty} />}
          />
        </Panel>
        <Panel
          title={n.questions.title}
          status={data.status}
          onRetry={data.reload}
          errorTitle={n.loadFailed}
          skeleton="bars"
        >
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{n.questions.hint}</p>
            <BarList
              rows={questions.slice(0, 8).map((q) => ({
                key: q.key,
                label: q.label,
                sublabel: fill(n.questions.sub, { yes: q.yes, total: q.total }),
                value: q.percent ?? 0,
              }))}
              format={(v) => `${formatDecimal(v)}%`}
              empty={<EmptyLine title={n.questions.empty} />}
            />
          </div>
        </Panel>
      </div>

      <Panel
        title={n.stores.title}
        status={data.status}
        onRetry={data.reload}
        errorTitle={n.loadFailed}
        skeleton="table"
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{n.stores.hint}</p>
          <SortableTable<StoreRow>
            caption={n.stores.title}
            rows={stores}
            rowKey={(r) => r.outletId}
            empty={<EmptyLine title={n.stores.empty} />}
            columns={[
              {
                key: 'store',
                header: n.stores.col.store,
                sortValue: (r) => r.outletName,
                cell: (r) => <span className="font-bold">{r.outletName}</span>,
              },
              {
                key: 'region',
                header: n.stores.col.region,
                sortValue: (r) => r.regionName,
                cell: (r) => r.regionName,
              },
              {
                key: 'cards',
                header: n.stores.col.cards,
                sortValue: (r) => r.cards,
                align: 'right',
                cell: (r) => <span className="num">{formatNumber(r.cards)}</span>,
              },
              {
                key: 'latest',
                header: n.stores.col.latest,
                sortValue: (r) => r.latestPercent ?? -1,
                align: 'right',
                cell: (r) => <span className="num font-bold">{percent(r.latestPercent)}</span>,
              },
              {
                key: 'delta',
                header: n.stores.col.delta,
                sortValue: (r) => r.delta ?? 0,
                cell: (r) => <DeltaText row={r} />,
              },
            ]}
          />
        </div>
      </Panel>

      <Panel
        title={n.competitors.title}
        status={data.status}
        onRetry={data.reload}
        errorTitle={n.loadFailed}
        skeleton="bars"
      >
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">{n.competitors.hint}</p>
          <div className="grid gap-6 md:grid-cols-3">
            {(
              [
                [n.competitors.brand, d?.competitors.byBrand ?? []],
                [n.competitors.type, d?.competitors.byType ?? []],
                [
                  n.competitors.month,
                  (d?.competitors.byMonth ?? []).map((m) => ({
                    key: formatMonth(m.month),
                    count: m.count,
                  })),
                ],
              ] as const
            ).map(([heading, list]) => (
              <section key={heading} className="grid content-start gap-2">
                <h3 className="font-heading text-sm font-bold">{heading}</h3>
                <BarList
                  rows={list.map((r) => ({ key: r.key, label: r.key, value: r.count }))}
                  format={formatNumber}
                  empty={<EmptyLine title={n.competitors.empty} />}
                />
              </section>
            ))}
          </div>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title={n.traffic.title}
          status={data.status}
          onRetry={data.reload}
          errorTitle={n.loadFailed}
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
            <StatCard label={n.traffic.reports} value={formatNumber(d?.traffic.reports ?? 0)} />
            <StatCard label={n.traffic.visitors} value={formatNumber(d?.traffic.visitors ?? 0)} />
            <StatCard
              label={n.traffic.approachedRate}
              value={percent(d?.traffic.approachedPercent ?? null)}
            />
            <StatCard
              label={n.traffic.browsingRate}
              value={percent(d?.traffic.browsingPercent ?? null)}
            />
          </div>
        </Panel>
        <Panel
          title={n.health.title}
          status={data.status}
          onRetry={data.reload}
          errorTitle={n.loadFailed}
        >
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{n.health.hint}</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
              <StatCard label={n.health.healthy} value={formatNumber(d?.visits.healthy ?? 0)} />
              <StatCard label={n.health.out} value={formatNumber(d?.visits.outOfStock ?? 0)} />
              <StatCard
                label={n.health.noStock}
                value={formatNumber(d?.visits.noStockVisit ?? 0)}
              />
              <StatCard label={n.health.noCard} value={formatNumber(d?.visits.noScorecard ?? 0)} />
            </div>
            <Link
              href="/dasbor/kunjungan"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary-text underline-offset-4 hover:underline"
            >
              {n.health.open}
            </Link>
          </div>
        </Panel>
      </div>
    </div>
  );
}
