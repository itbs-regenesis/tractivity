'use client';

import { useId, useState } from 'react';
import { metricValue } from '@/components/kpi/kpi-progress';
import { StatusPill } from '@/components/kpi/status-pill';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import type { KpiPeriod } from '@/domain/enums';
import { api } from '@/lib/api-client';
import type { RegionDto } from '@/lib/api-schemas';
import type { AttainmentDto, EvalGroupDto, EvalItemDto } from '@/lib/api-schemas-kpi';
import { formatBusinessDate, formatMonth, formatPct } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';

type Row = AttainmentDto['rows'][number];
const PERIODS: KpiPeriod[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'RANGE'];

function Items({ group }: { group: EvalGroupDto }) {
  if (group.items.length === 0)
    return <p className="text-xs text-muted-foreground">{t.dash.attainment.noKpi}</p>;
  return (
    <table className="w-full min-w-max text-xs">
      <thead className="text-left text-muted-foreground">
        <tr>
          <th className="py-1 pr-3 font-medium">{t.dash.attainment.kpi}</th>
          <th className="py-1 pr-3 text-right font-medium">{t.dash.attainment.actual}</th>
          <th className="py-1 pr-3 text-right font-medium">{t.dash.attainment.target}</th>
          <th className="py-1 pr-3 text-right font-medium">{t.dash.attainment.pct}</th>
          <th className="py-1 font-medium">{t.dash.attainment.statusLabel}</th>
        </tr>
      </thead>
      <tbody>
        {group.items.map((item: EvalItemDto) => (
          <tr
            key={`${item.seriesId}-${item.outletId ?? ''}-${item.windowStart}`}
            className="border-t"
          >
            <td className="py-1.5 pr-3">
              {item.kpiName}
              {item.outletName ? (
                <span className="text-muted-foreground">, {item.outletName}</span>
              ) : null}
            </td>
            <td className="num py-1.5 pr-3 text-right">{metricValue(item.metric, item.actual)}</td>
            <td className="num py-1.5 pr-3 text-right">
              {item.target === null ? '-' : metricValue(item.metric, item.target)}
            </td>
            <td className="num py-1.5 pr-3 text-right">
              {item.pct === null ? '-' : formatPct(item.pct)}
            </td>
            <td className="py-1.5">
              {item.status ? (
                <StatusPill status={item.status} label={t.kpi.status[item.status]} />
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AttainmentScreen({ today }: { today: BusinessDate }) {
  const periodId = useId();
  const dateId = useId();
  const endId = useId();
  const [period, setPeriod] = useState<KpiPeriod>('MONTHLY');
  const [date, setDate] = useState<string>(today);
  const [rangeEnd, setRangeEnd] = useState<string>(today);
  const [regionId, setRegionId] = useState('');
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const data = useAsync(
    () =>
      valid
        ? api<AttainmentDto>('GET', '/attainment', {
            query: {
              period,
              date,
              ...(period === 'RANGE' && { rangeEnd }),
              ...(regionId && { regionId }),
            },
          })
        : Promise.reject(new Error('date')),
    [period, date, rangeEnd, regionId],
  );

  const monthValue = date.slice(0, 7);
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.attainment.title}</h1>
        <p className="text-sm text-muted-foreground">{t.dash.attainment.hint}</p>
      </header>

      <section
        className="grid grid-cols-2 gap-3 rounded-2xl bg-card clay-flat p-4 sm:grid-cols-4 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2"
        aria-label={t.dash.filters.label}
      >
        <label htmlFor={periodId} className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.filters.period}
          <NativeSelect
            id={periodId}
            value={period}
            onChange={(e) => setPeriod(e.target.value as KpiPeriod)}
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t.dash.attainment.period[p]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label htmlFor={dateId} className="grid gap-1 text-xs font-medium text-muted-foreground">
          {period === 'MONTHLY'
            ? t.dash.attainment.month
            : period === 'WEEKLY'
              ? t.dash.attainment.week
              : period === 'RANGE'
                ? t.dash.attainment.rangeStart
                : t.dash.attainment.day}
          {period === 'MONTHLY' ? (
            <Input
              id={dateId}
              type="month"
              value={monthValue}
              onChange={(e) => e.target.value && setDate(`${e.target.value}-15`)}
            />
          ) : (
            <Input id={dateId} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          )}
        </label>
        {period === 'RANGE' ? (
          <label htmlFor={endId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.attainment.rangeEnd}
            <Input
              id={endId}
              type="date"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.filters.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{t.dash.filters.allRegions}</option>
            {regions.status === 'ready' &&
              regions.data.items.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </NativeSelect>
        </label>
      </section>

      <Panel
        title={t.dash.attainment.title}
        status={data.status}
        onRetry={data.reload}
        errorTitle={t.dash.attainment.loadFailed}
      >
        {data.status === 'ready' ? (
          <div className="grid gap-3">
            <p className="text-xs text-muted-foreground">
              {period === 'MONTHLY' ? formatMonth(date.slice(0, 7)) : formatBusinessDate(date)} ·{' '}
              {fill(t.dash.attainment.legend, {
                red: data.data.thresholds.redBelow,
                green: data.data.thresholds.greenFrom,
              })}
            </p>
            <SortableTable<Row>
              caption={t.dash.attainment.title}
              rows={data.data.rows}
              rowKey={(r) => r.baId}
              initialSort={{ key: 'score', direction: 'desc' }}
              empty={
                <EmptyLine title={t.dash.attainment.empty} hint={t.dash.attainment.emptyHint} />
              }
              columns={[
                {
                  key: 'ba',
                  header: t.dash.attainment.ba,
                  sortValue: (r) => r.baName,
                  cell: (r) => (
                    <div>
                      <p className="font-medium">{r.baName}</p>
                      <p className="text-xs text-muted-foreground">{r.regionName}</p>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-primary">
                          {fill(t.dash.attainment.expand, { name: r.baName })}
                        </summary>
                        <div className="mt-2 overflow-x-auto">
                          <Items group={r.group} />
                        </div>
                      </details>
                    </div>
                  ),
                },
                {
                  key: 'score',
                  header: t.dash.attainment.score,
                  align: 'right',
                  sortValue: (r) => r.group.score ?? -1,
                  cell: (r) =>
                    r.group.score === null || r.group.scoreStatus === null ? (
                      <span className="text-xs text-muted-foreground">
                        {t.dash.attainment.noTargets}
                      </span>
                    ) : (
                      <div className="grid justify-items-end gap-1">
                        <span className="text-lg font-bold">{formatPct(r.group.score)}</span>
                        <StatusPill
                          status={r.group.scoreStatus}
                          label={t.kpi.status[r.group.scoreStatus]}
                        />
                      </div>
                    ),
                },
                {
                  key: 'kpis',
                  header: t.dash.attainment.kpi,
                  align: 'right',
                  sortValue: (r) => r.group.items.length,
                  cell: (r) => r.group.items.length,
                },
              ]}
            />
          </div>
        ) : null}
      </Panel>
      {data.status === 'loading' ? <Skeleton className="h-4 w-1" aria-hidden="true" /> : null}
    </div>
  );
}
