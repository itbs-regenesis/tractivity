'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { DaAnalytics } from '@/components/analytics/da-analytics';
import { metricValue, unitAfter } from '@/components/kpi/kpi-progress';
import { ProgressBar, StatusPill } from '@/components/kpi/status-pill';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import type { KpiPeriod } from '@/domain/enums';
import { api } from '@/lib/api-client';
import type { RegionDto } from '@/lib/api-schemas';
import type { AttainmentDto, EvalGroupDto, EvalItemDto } from '@/lib/api-schemas-kpi';
import { formatBusinessDate, formatMonth, formatPct } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idAnalytics as a } from '@/lib/i18n/id-analytics';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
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
            {unitAfter(item.metric)}
            {item.status ? ` · ${t.kpi.status[item.status]}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * One DA in the list: who, the combined score with its status, and a disclosure that opens the
 * KPIs and the analysis under the same row. While it is open the name stays at the top of the
 * screen with its close button, and Escape or the button at the end closes it too.
 */
function BaRow({ row, today }: { row: Row; today: BusinessDate }) {
  const [open, setOpen] = useState(false);
  const item = useRef<HTMLLIElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { group } = row;
  const status = group.scoreStatus;
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const kpi of group.items) if (kpi.status) counts[kpi.status] += 1;

  /** Closing from far down: back to the button that opened it, with its row in view. */
  const close = () => {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
    window.requestAnimationFrame(() => item.current?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <li
      ref={item}
      onKeyDown={(ev) => {
        // a popup inside (a date, a list) takes Escape for itself first
        if (ev.key === 'Escape' && open && !ev.defaultPrevented) close();
      }}
      className="min-w-0 scroll-mt-20 rounded-[var(--radius-card)] bg-card clay-flat"
    >
      <div
        className={cn(
          'relative flex items-center gap-3 rounded-[var(--radius-card)] p-3 sm:p-4',
          !open && 'hover:bg-accent/50',
          open &&
            'sticky top-[var(--sticky-top)] z-20 rounded-b-none border-b border-border bg-card lg:top-0',
        )}
      >
        <span
          aria-hidden="true"
          className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold max-[359px]:hidden ${tintOf(row.baName)}`}
        >
          {initials(row.baName)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold">{row.baName}</h3>
          <p className="truncate text-xs text-muted-foreground">{row.regionName ?? '-'}</p>
        </div>
        {group.score !== null && status !== null ? (
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            <span className={`num text-2xl font-bold ${SCORE_TEXT[status]}`}>
              {formatPct(group.score)}
            </span>
            <span className="max-sm:sr-only">
              <StatusPill status={status} label={t.kpi.status[status]} />
            </span>
          </div>
        ) : (
          <p className="max-w-24 text-right text-xs text-muted-foreground sm:max-w-none">
            {t.dash.attainment.noTargets}
          </p>
        )}
        {/* after:inset-0 makes the whole row the target; the button itself stays a real button */}
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={fill(open ? t.dash.attainment.collapse : t.dash.attainment.expand, {
            name: row.baName,
          })}
          onClick={() => setOpen(!open)}
          className="flex size-12 shrink-0 items-center justify-center gap-1 rounded-full text-sm font-medium text-primary-text after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[var(--radius-card)] focus-visible:after:ring-[3px] focus-visible:after:ring-ring focus-visible:after:ring-inset sm:w-40 sm:justify-end"
        >
          <span className="max-sm:hidden">
            {open ? t.dash.attainment.collapseShort : t.dash.attainment.expandShort}
          </span>
          <ChevronDown className={cn('size-5', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </div>

      {group.items.length > 0 ? (
        <div className="grid gap-1.5 px-3 pb-3 sm:px-4 sm:pb-4">
          {group.score !== null && status !== null ? (
            <ProgressBar
              pct={group.score}
              status={status}
              label={`${row.baName}, ${t.kpi.status[status]}`}
            />
          ) : null}
          <p className="num text-xs text-muted-foreground">
            {fill(t.dash.attainment.kpiCount, {
              n: group.items.length,
              green: counts.green,
              yellow: counts.yellow,
              red: counts.red,
            })}
          </p>
        </div>
      ) : null}

      {open ? (
        <div id={panelId} className="grid min-w-0 gap-4 px-3 pt-3 pb-4 sm:px-4">
          <Items group={group} />
          <section
            aria-label={fill(a.staffTitle, { name: row.baName })}
            className="grid min-w-0 gap-3 border-t border-border pt-4"
          >
            <h4 className="text-base font-semibold">{fill(a.staffTitle, { name: row.baName })}</h4>
            <DaAnalytics
              path={`/analytics/da/${row.baId}`}
              today={today}
              download={{
                path: '/exports/nominal-penjualan',
                query: { baId: row.baId, format: 'xlsx' },
              }}
            />
          </section>
          <Button type="button" variant="outline" className="min-h-12 sm:w-fit" onClick={close}>
            <ChevronUp className="size-4" aria-hidden="true" />
            {fill(t.dash.attainment.collapse, { name: row.baName })}
          </Button>
        </div>
      ) : null}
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
  // DA without a score (no target) go last whatever the order
  const sorted = [...rows].sort((a, b) => {
    if (sort === 'name') return a.baName.localeCompare(b.baName, 'id');
    const x = a.group.score ?? (sort === 'low' ? 1e9 : -1e9);
    const y = b.group.score ?? (sort === 'low' ? 1e9 : -1e9);
    return sort === 'low' ? x - y : y - x;
  });
  return (
    <div className="grid gap-6">
      <PageHeader title={t.dash.attainment.title} description={t.dash.attainment.hint} />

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
            <DateField
              id={dateId}
              mode="month"
              today={today}
              value={monthValue}
              onValueChange={(v) => v && setDate(`${v}-15`)}
            />
          ) : (
            <DateField id={dateId} today={today} value={date} onValueChange={setDate} />
          )}
        </label>
        {period === 'RANGE' ? (
          <label htmlFor={endId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.attainment.rangeEnd}
            <DateField id={endId} today={today} value={rangeEnd} onValueChange={setRangeEnd} />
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
                <ul className="grid gap-3 rise-list">
                  {sorted.map((r) => (
                    <BaRow key={r.baId} row={r} today={today} />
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
