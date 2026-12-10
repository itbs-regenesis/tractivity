'use client';

import { CalendarDays, Download } from 'lucide-react';
import { useId, useState } from 'react';
import { SortableTable } from '@/components/dash/sortable-table';
import { useToast } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Skeleton } from '@/components/ui/skeleton';
import { addDays, type BusinessDate, lastDayOf, monthOfDate, weekStartOf } from '@/domain/dates';
import { api, apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { DaAnalyticsDto } from '@/lib/api-schemas-analytics';
import { formatBusinessDate, formatNumber, formatRupiah, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idAnalytics as a } from '@/lib/i18n/id-analytics';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { WeeklyChart } from './weekly-chart';

type Preset = 'thisMonth' | 'lastMonth' | 'threeMonths' | 'thisWeek' | 'lastWeek' | 'custom';
const PRESETS: Preset[] = [
  'thisMonth',
  'lastMonth',
  'threeMonths',
  'thisWeek',
  'lastWeek',
  'custom',
];

export function periodOf(preset: Exclude<Preset, 'custom'>, today: BusinessDate) {
  const week = weekStartOf(today);
  if (preset === 'thisWeek') return { from: week, to: today };
  if (preset === 'lastWeek') return { from: addDays(week, -7), to: addDays(week, -1) };
  const monthStart = `${monthOfDate(today)}-01` as BusinessDate;
  if (preset === 'thisMonth') return { from: monthStart, to: today };
  const previous = monthOfDate(addDays(monthStart, -1));
  // this month and the two before it, so the weekly columns show a trend
  if (preset === 'threeMonths') {
    const first = monthOfDate(addDays(`${previous}-01` as BusinessDate, -1));
    return { from: `${first}-01` as BusinessDate, to: today };
  }
  return { from: `${previous}-01` as BusinessDate, to: lastDayOf(previous) };
}

const unitsText = (n: number) => fill(a.units, { n: formatNumber(n) });

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 gap-0.5 rounded-2xl bg-muted/50 px-3 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="num text-lg font-bold break-words">{value}</p>
    </div>
  );
}

/** A ranking with a bar behind each row, so the sizes compare at a glance. */
function Ranking({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: Array<{ key: string; name: string; detail: string; value: number }>;
  empty: string;
}) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const shown = all ? rows : rows.slice(0, 5);
  return (
    <div className="grid content-start gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ol className="grid gap-2">
        {shown.map((row, index) => (
          <li key={row.key} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 font-medium">
                <span className="num mr-2 text-muted-foreground">{index + 1}</span>
                {row.name}
              </span>
              <span className="num shrink-0 font-semibold">{row.detail}</span>
            </div>
            <div className="h-2 rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
      {rows.length > 5 ? (
        <Button type="button" variant="ghost" className="w-fit" onClick={() => setAll(!all)}>
          {all ? a.showLess : fill(a.showAll, { n: rows.length })}
        </Button>
      ) : null}
    </div>
  );
}

/** Days with sales listed open before the list folds away. */
const DAYS_OPEN = 14;

/** One bar per day of sales, highest day full height; an event day carries a calendar mark. */
function Daily({ data }: { data: DaAnalyticsDto }) {
  const max = Math.max(1, ...data.daily.map((d) => d.valueIdr));
  const withEvent = (date: string) =>
    data.events.filter((ev) => ev.startDate <= date && date <= ev.endDate).map((ev) => ev.name);
  return (
    <details open={data.daily.length <= DAYS_OPEN}>
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 text-base font-semibold">
        {a.daily}
        <span className="text-sm font-normal text-muted-foreground">
          {fill(a.days, { n: data.daily.length })}
        </span>
      </summary>
      <ul className="grid gap-1.5 pt-1">
        {data.daily.map((day) => {
          const events = withEvent(day.date);
          return (
            <li
              key={day.date}
              className="grid grid-cols-[4.5rem_1fr] items-center gap-2 text-sm sm:grid-cols-[6rem_1fr_auto]"
            >
              <span className="text-xs text-muted-foreground">
                {formatBusinessDate(day.date, 'short')}
              </span>
              <span className="grid gap-0.5">
                <span className="h-3 rounded-full bg-muted" aria-hidden="true">
                  <span
                    className={cn(
                      'block h-full rounded-full',
                      events.length > 0 ? 'bg-info' : 'bg-primary',
                    )}
                    style={{ width: `${Math.max(2, (day.valueIdr / max) * 100)}%` }}
                  />
                </span>
                {events.length > 0 ? (
                  <span className="flex items-center gap-1 text-xs text-info">
                    <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
                    {events.join(', ')}
                  </span>
                ) : null}
              </span>
              <span className="num col-start-2 text-xs font-semibold sm:col-start-3 sm:text-right">
                {formatRupiah(day.valueIdr)} · {unitsText(day.units)}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * The analysis of one DA over a period (D174), the same on the DA's own screen and in the staff
 * attainment page: totals, days, best products and stores, the events of the period and the log,
 * with an Excel download.
 */
export function DaAnalytics({
  path,
  today,
  download,
}: {
  /** The API that answers with the figures. */
  path: string;
  today: BusinessDate;
  /** Where the Excel file comes from, and what it needs besides the period. */
  download: { path: string; query?: Record<string, string> };
}) {
  const fromId = useId();
  const toId = useId();
  const { toast } = useToast();
  const [preset, setPreset] = useState<Preset>('thisMonth');
  const [custom, setCustom] = useState(() => periodOf('thisMonth', today));
  const [downloading, setDownloading] = useState(false);
  const period = preset === 'custom' ? custom : periodOf(preset, today);
  const result = useAsync(
    () => api<DaAnalyticsDto>('GET', path, { query: period }),
    [path, period.from, period.to],
  );

  async function save() {
    setDownloading(true);
    try {
      await apiDownload(download.path, { ...download.query, from: period.from, to: period.to });
      toast({ tone: 'success', title: a.downloaded });
    } catch (e) {
      toast({ tone: 'error', title: describeError(e) });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
        <legend className="sr-only">{a.period}</legend>
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={preset === p}
            onClick={() => {
              if (p === 'custom') setCustom(period);
              setPreset(p);
            }}
            className={cn(
              'min-h-12 rounded-full border px-4 text-sm font-semibold',
              preset === p
                ? 'border-primary bg-primary text-primary-foreground clay-flat'
                : 'border-border bg-card text-foreground',
            )}
          >
            {a.presets[p]}
          </button>
        ))}
      </fieldset>
      {preset === 'custom' ? (
        <div className="grid grid-cols-2 gap-3">
          <label htmlFor={fromId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {a.from}
            <DateField
              id={fromId}
              today={today}
              value={custom.from}
              onValueChange={(v) =>
                v &&
                setCustom({
                  from: v as BusinessDate,
                  to: v > custom.to ? (v as BusinessDate) : custom.to,
                })
              }
            />
          </label>
          <label htmlFor={toId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {a.to}
            <DateField
              id={toId}
              today={today}
              min={custom.from}
              value={custom.to}
              onValueChange={(v) => v && setCustom({ ...custom, to: v as BusinessDate })}
            />
          </label>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {fill(a.range, {
            from: formatBusinessDate(period.from, 'short'),
            to: formatBusinessDate(period.to, 'short'),
          })}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-12"
          loading={downloading}
          onClick={() => void save()}
        >
          <Download className="size-4" aria-hidden="true" />
          {a.download}
        </Button>
      </div>

      {result.status === 'loading' ? (
        <div className="grid gap-3" role="status" aria-busy="true" aria-label={a.loading}>
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : result.status === 'error' ? (
        <ErrorState title={a.loadFailed} onRetry={result.reload} />
      ) : (
        <Body data={result.data} today={today} />
      )}
    </div>
  );
}

function Body({ data, today }: { data: DaAnalyticsDto; today: BusinessDate }) {
  const { totals } = data;
  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile label={a.value} value={formatRupiah(totals.valueIdr)} />
        <Tile label={a.unitsSold} value={formatNumber(totals.units)} />
        <Tile label={a.transactions} value={formatNumber(totals.transactions)} />
        <Tile label={a.activeDays} value={formatNumber(totals.activeDays)} />
        <Tile
          label={a.perTransaction}
          value={
            totals.valuePerTransaction === null ? '-' : formatRupiah(totals.valuePerTransaction)
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">{a.valueNote}</p>
      {data.unpricedUnits > 0 ? (
        <p role="note" className="text-sm text-warning">
          {fill(a.unpriced, { n: data.unpricedUnits })}
        </p>
      ) : null}

      {data.log.length === 0 && totals.activeDays === 0 ? (
        <p className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {a.emptyAll}
        </p>
      ) : (
        <>
          {data.daily.length > 0 ? (
            <WeeklyChart
              daily={data.daily}
              from={data.from as BusinessDate}
              to={data.to as BusinessDate}
              today={today}
            />
          ) : null}
          <div className="grid gap-5 md:grid-cols-2">
            <Ranking
              title={a.topProducts}
              empty={a.empty}
              rows={data.products.map((p) => ({
                key: p.productId,
                name: p.name,
                detail: `${unitsText(p.units)} · ${formatRupiah(p.valueIdr)}`,
                value: p.units,
              }))}
            />
            <Ranking
              title={a.topStores}
              empty={a.empty}
              rows={data.stores.map((s) => ({
                key: s.outletId,
                name: s.name,
                detail: `${formatRupiah(s.valueIdr)} · ${fill(a.days, { n: s.activeDays })}`,
                value: s.valueIdr,
              }))}
            />
          </div>

          {data.daily.length > 0 ? <Daily data={data} /> : null}

          {data.events.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="text-base font-semibold">{a.events}</h3>
              <ul className="grid gap-1 text-sm">
                {data.events.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap justify-between gap-x-3">
                    <span className="font-medium">{ev.name}</span>
                    <span className="text-muted-foreground">
                      {formatBusinessDate(ev.startDate, 'short')}
                      {ev.startDate === ev.endDate
                        ? ''
                        : ` - ${formatBusinessDate(ev.endDate, 'short')}`}
                      {' · '}
                      {ev.outlets.join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid min-w-0 gap-2">
            <h3 className="text-base font-semibold">{a.log}</h3>
            <SortableTable<DaAnalyticsDto['log'][number]>
              caption={a.log}
              rows={data.log}
              rowKey={(r) => r.saleId}
              initialSort={{ key: 'when', direction: 'desc' }}
              empty={<p className="text-sm text-muted-foreground">{a.noSales}</p>}
              columns={[
                {
                  key: 'when',
                  header: a.when,
                  sortValue: (r) => r.serverTime,
                  cell: (r) =>
                    `${formatBusinessDate(r.businessDate, 'short')} ${formatTime(new Date(r.serverTime))}`,
                },
                {
                  key: 'value',
                  header: a.value,
                  kind: 'number',
                  align: 'right',
                  sortValue: (r) => r.valueIdr,
                  cell: (r) =>
                    r.voided ? (
                      <span className="text-muted-foreground">{a.voided}</span>
                    ) : (
                      formatRupiah(r.valueIdr)
                    ),
                },
                {
                  key: 'items',
                  header: a.items,
                  kind: 'text',
                  cell: (r) => r.items.map((i) => `${i.name} x${i.qty}`).join(', '),
                },
                {
                  key: 'store',
                  header: a.store,
                  kind: 'text',
                  sortValue: (r) => r.outletName,
                  cell: (r) => r.outletName,
                },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
