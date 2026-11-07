'use client';

import { useId, useState } from 'react';
import { metricValue } from '@/components/kpi/kpi-progress';
import { ProgressBar, StatusPill } from '@/components/kpi/status-pill';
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

type Row = AttainmentDto['rows'][number];
const PERIODS: KpiPeriod[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'RANGE'];

/** The tint of a person's initials: stable per name, pale, never a status colour. */
const TINTS = [
  'bg-secondary text-secondary-foreground',
  'bg-accent text-accent-foreground',
  'bg-warm-soft text-warm',
  'bg-info-soft text-info',
];
function tintOf(name: string): string {
  let sum = 0;
  for (const ch of name) sum += ch.charCodeAt(0);
  return TINTS[sum % TINTS.length] ?? TINTS[0] ?? '';
}
const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

const SCORE_TEXT = { green: 'text-success', yellow: 'text-warning', red: 'text-danger' } as const;

function Items({ group }: { group: EvalGroupDto }) {
  if (group.items.length === 0)
    return <p className="text-xs text-muted-foreground">{t.dash.attainment.noKpi}</p>;
  return (
    <ul className="grid gap-3">
      {group.items.map((item: EvalItemDto) => (
        <li
          key={`${item.seriesId}-${item.outletId ?? ''}-${item.windowStart}`}
          className="grid gap-1.5"
        >
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-medium">
              {item.kpiName}
              {item.outletName ? (
                <span className="font-normal text-muted-foreground">, {item.outletName}</span>
              ) : null}
            </span>
            <span className="num shrink-0 font-semibold">
              {item.pct === null ? '-' : formatPct(item.pct)}
            </span>
          </div>
          {item.pct !== null && item.status ? (
            <ProgressBar
              pct={item.pct}
              status={item.status}
              label={`${item.kpiName}, ${t.kpi.status[item.status]}`}
            />
          ) : null}
          <p className="num text-xs text-muted-foreground">
            {metricValue(item.metric, item.actual)} /{' '}
            {item.target === null ? '-' : metricValue(item.metric, item.target)}{' '}
            {t.kpi.unit[item.metric]}
            {item.status ? ` · ${t.kpi.status[item.status]}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** One BA: who, the combined score in large type with its status, and the KPIs behind it. */
function BaCard({ row }: { row: Row }) {
  const { group } = row;
  const status = group.scoreStatus;
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const item of group.items) if (item.status) counts[item.status] += 1;
  return (
    <li className="grid content-start gap-3 rounded-[var(--radius-card)] bg-card p-4 clay-flat">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${tintOf(row.baName)}`}
        >
          {initials(row.baName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{row.baName}</p>
          <p className="truncate text-xs text-muted-foreground">{row.regionName ?? '-'}</p>
        </div>
        {group.score !== null && status !== null ? (
          <div className="grid justify-items-end gap-1">
            <span className={`num text-2xl font-bold ${SCORE_TEXT[status]}`}>
              {formatPct(group.score)}
            </span>
            <StatusPill status={status} label={t.kpi.status[status]} />
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">{t.dash.attainment.noTargets}</span>
        )}
      </div>
      {group.score !== null && status !== null ? (
        <ProgressBar
          pct={group.score}
          status={status}
          label={`${row.baName}, ${t.kpi.status[status]}`}
        />
      ) : null}
      {group.items.length > 0 ? (
        <p className="num text-xs text-muted-foreground">
          {fill(t.dash.attainment.kpiCount, {
            n: group.items.length,
            green: counts.green,
            yellow: counts.yellow,
            red: counts.red,
          })}
        </p>
      ) : null}
      <details className="group/kpi">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-text">
          {fill(t.dash.attainment.expand, { name: row.baName })}
        </summary>
        <div className="pt-2">
          <Items group={group} />
        </div>
      </details>
    </li>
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
  const [sort, setSort] = useState<'high' | 'low' | 'name'>('low');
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
  const rows = data.status === 'ready' ? data.data.rows : [];
  // BAs without a score (no target) go last whatever the order
  const sorted = [...rows].sort((a, b) => {
    if (sort === 'name') return a.baName.localeCompare(b.baName, 'id');
    const x = a.group.score ?? (sort === 'low' ? 1e9 : -1e9);
    const y = b.group.score ?? (sort === 'low' ? 1e9 : -1e9);
    return sort === 'low' ? x - y : y - x;
  });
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
            {data.data.rows.length === 0 ? (
              <EmptyLine title={t.dash.attainment.empty} hint={t.dash.attainment.emptyHint} />
            ) : (
              <>
                <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-2xl bg-card clay-flat">
                  {(['green', 'yellow', 'red'] as const).map((s) => (
                    <div key={s} className="grid gap-0.5 px-4 py-3">
                      <p className="text-xs font-medium text-muted-foreground">{t.kpi.status[s]}</p>
                      <p className={`num text-3xl font-bold ${SCORE_TEXT[s]}`}>
                        {data.data.rows.filter((r) => r.group.scoreStatus === s).length}
                      </p>
                      <p className="text-xs text-muted-foreground">{t.dash.attainment.bas}</p>
                    </div>
                  ))}
                </div>
                <label className="grid max-w-xs gap-1 text-xs font-medium text-muted-foreground">
                  {t.dash.attainment.sortBy}
                  <NativeSelect
                    value={sort}
                    onChange={(e) => setSort(e.target.value as 'high' | 'low' | 'name')}
                  >
                    <option value="low">{t.dash.attainment.sortLow}</option>
                    <option value="high">{t.dash.attainment.sortHigh}</option>
                    <option value="name">{t.dash.attainment.sortName}</option>
                  </NativeSelect>
                </label>
                <ul className="grid gap-3 rise-list md:grid-cols-2 xl:grid-cols-3">
                  {sorted.map((r) => (
                    <BaCard key={r.baId} row={r} />
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}
      </Panel>
      {data.status === 'loading' ? <Skeleton className="h-4 w-1" aria-hidden="true" /> : null}
    </div>
  );
}
