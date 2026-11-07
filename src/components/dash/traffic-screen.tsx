'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import { api, apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { TrafficDayDto, TrafficListDto } from '@/lib/api-schemas-field';
import { formatBusinessDate, formatDecimal, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { FilterBar } from './filter-bar';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { filterQuery, useFilters } from './use-filters';

const pct = (value: number | null) => (value === null ? '-' : `${formatDecimal(value)}%`);

/** One step of the funnel: the figure in type, what it is, and its share of the visitors. */
function Step({
  label,
  value,
  share,
  hint,
}: {
  label: string;
  value: number;
  share?: number | null;
  hint?: string;
}) {
  return (
    <div className="grid content-start gap-1 px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="num text-3xl font-bold tracking-tight">{formatNumber(value)}</p>
      {share !== undefined ? (
        <p className="num text-xs text-muted-foreground">
          {share === null ? '-' : fill(t.dash.traffic.ofVisitors, { pct: pct(share) })}
        </p>
      ) : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** The gap between what the cashier counted and what the BA logged, in words and a tag. */
function Gap({ day }: { day: TrafficDayDto }) {
  const store = day.current?.storeUriageTransactions;
  if (store === null || store === undefined)
    return <span className="text-muted-foreground">-</span>;
  const diff = store - day.uriageTransactions;
  if (diff === 0) return <Badge variant="secondary">{t.dash.traffic.gapNone}</Badge>;
  return (
    <Badge variant="outline" className="whitespace-nowrap">
      {diff > 0
        ? fill(t.dash.traffic.gapBa, { n: diff })
        : fill(t.dash.traffic.gapStore, { n: -diff })}
    </Badge>
  );
}

function Trail({ day }: { day: TrafficDayDto }) {
  if (!day.trail) return <span className="text-muted-foreground">{t.dash.traffic.notFilled}</span>;
  return (
    <span className="num grid gap-0.5 whitespace-nowrap">
      <span>
        {formatTime(new Date(day.trail.recordedAt))} · {day.trail.recordedByName}
      </span>
      <span className="text-xs text-muted-foreground">
        {t.dash.traffic.captured} {formatTime(new Date(day.trail.capturedAt))}
        {day.trail.late ? ` · ${t.dash.traffic.late}` : ''}
      </span>
    </span>
  );
}

function RevisionSheet({ day, onClose }: { day: TrafficDayDto | null; onClose: () => void }) {
  const revisions = useAsync(
    () =>
      day
        ? api<{
            items: Array<{
              revision: number;
              visitors: number;
              approached: number;
              browsing: number;
              storeUriageTransactions: number | null;
              note: string | null;
              trail: NonNullable<TrafficDayDto['trail']>;
            }>;
          }>('GET', `/traffic/${day.shiftId}/revisions`)
        : Promise.resolve({ items: [] }),
    [day?.shiftId],
  );
  return (
    <Sheet open={day !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t.dash.traffic.detailTitle}</SheetTitle>
          <SheetDescription>
            {day
              ? `${day.baName}, ${day.outletName}, ${formatBusinessDate(day.businessDate)}. ${t.dash.traffic.detailHint}`
              : ''}
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-3 px-4 pb-6">
          {revisions.status === 'loading' ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : revisions.status === 'error' ? (
            <p role="alert" className="text-sm text-danger">
              {t.dash.traffic.loadFailed}
            </p>
          ) : (
            <ol className="grid gap-2">
              {revisions.data.items.map((r, index) => (
                <li key={r.revision} className="grid gap-1 rounded-2xl bg-card p-3 clay-flat">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {fill(t.dash.traffic.revision, { n: r.revision })}
                    {index === 0 ? (
                      <Badge variant="secondary">{t.dash.traffic.current}</Badge>
                    ) : null}
                  </p>
                  <dl className="num grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-muted-foreground">{t.dash.traffic.visitors}</dt>
                      <dd>{formatNumber(r.visitors)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t.dash.traffic.approached}</dt>
                      <dd>{formatNumber(r.approached)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t.dash.traffic.browsing}</dt>
                      <dd>{formatNumber(r.browsing)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">{t.dash.traffic.storeTx}</dt>
                      <dd>
                        {r.storeUriageTransactions === null
                          ? '-'
                          : formatNumber(r.storeUriageTransactions)}
                      </dd>
                    </div>
                  </dl>
                  {r.note ? (
                    <p className="text-sm">
                      <span className="text-xs text-muted-foreground">{t.dash.traffic.note}: </span>
                      {r.note}
                    </p>
                  ) : null}
                  <p className="num text-xs text-muted-foreground">
                    {t.dash.traffic.recorded} {formatTime(new Date(r.trail.recordedAt))} ·{' '}
                    {t.dash.traffic.captured} {formatTime(new Date(r.trail.capturedAt))} ·{' '}
                    {r.trail.recordedByName}
                    {r.trail.late ? ` · ${t.dash.traffic.late}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Data Traffic for Manager and SPV: the funnel of the period, then one row per work day. */
export function TrafficScreen({ today, canExport }: { today: BusinessDate; canExport: boolean }) {
  const { filters, update } = useFilters(today, '7d');
  const query = filterQuery(filters);
  const key = JSON.stringify(query);
  const list = useAsync(() => api<TrafficListDto>('GET', '/traffic', { query }), [key], {
    pollMs: 60_000,
  });
  const [detail, setDetail] = useState<TrafficDayDto | null>(null);
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      await apiDownload('/exports/data-traffic', { ...query, format: 'xlsx' });
    } catch (e) {
      toast({ title: describeError(e), tone: 'error' });
    } finally {
      setDownloading(false);
    }
  }

  const f = list.status === 'ready' ? list.data.funnel : null;
  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.dash.traffic.title}</h1>
          <p className="text-sm text-muted-foreground">{t.dash.traffic.hint}</p>
        </div>
        {canExport ? (
          <Button variant="outline" onClick={download} disabled={downloading}>
            <Download className="size-4" aria-hidden="true" />
            {downloading ? t.exports.xlsx : t.dash.traffic.export}
          </Button>
        ) : null}
      </header>
      <FilterBar filters={filters} onChange={update} defaultPreset="7d" />

      <Panel
        title={t.dash.traffic.funnel}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.traffic.loadFailed}
      >
        {f ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-2xl bg-card clay-flat lg:grid-cols-4 lg:divide-y-0">
              <Step label={t.dash.traffic.visitors} value={f.visitors} />
              <Step label={t.dash.traffic.approached} value={f.approached} share={f.approachRate} />
              <Step label={t.dash.traffic.browsing} value={f.browsing} share={f.browsingRate} />
              <Step label={t.dash.traffic.bought} value={f.bought} share={f.buyingRate} />
            </div>
            <div className="grid gap-1.5" aria-hidden="true">
              {[
                { key: 'v', value: f.visitors, tone: 'bg-primary' },
                { key: 'a', value: f.approached, tone: 'bg-primary/70' },
                { key: 'b', value: f.browsing, tone: 'bg-primary/50' },
                { key: 'p', value: f.bought, tone: 'bg-primary/35' },
              ].map((bar) => (
                <div key={bar.key} className="h-2 rounded-full bg-muted">
                  <div
                    className={cn('h-full rounded-full transition-[width] duration-300', bar.tone)}
                    style={{
                      width: `${f.visitors > 0 ? Math.min(100, (bar.value / f.visitors) * 100) : 0}%`,
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {t.dash.traffic.boughtHint}{' '}
              {f.daysMissing > 0
                ? fill(t.dash.traffic.daysMissing, { n: f.daysMissing })
                : f.daysReported > 0
                  ? t.dash.traffic.daysAllFilled
                  : ''}
            </p>
          </div>
        ) : null}
      </Panel>

      <Panel
        title={t.dash.traffic.table}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.traffic.loadFailed}
      >
        {list.status === 'ready' ? (
          <div className="grid gap-3">
            <SortableTable<TrafficDayDto>
              caption={t.dash.traffic.table}
              rows={list.data.days}
              rowKey={(d) => d.shiftId}
              initialSort={{ key: 'date', direction: 'desc' }}
              empty={<EmptyLine title={t.dash.traffic.empty} hint={t.dash.traffic.emptyHint} />}
              columns={[
                {
                  key: 'date',
                  header: t.dash.traffic.date,
                  sortValue: (d) => d.businessDate,
                  cell: (d) => (
                    <span className="num whitespace-nowrap">
                      {formatBusinessDate(d.businessDate, 'short')}
                    </span>
                  ),
                },
                {
                  key: 'ba',
                  header: t.dash.traffic.ba,
                  sortValue: (d) => d.baName,
                  cell: (d) => (
                    <span className="grid">
                      <span className="font-medium">{d.baName}</span>
                      <span className="text-xs text-muted-foreground">{d.outletName}</span>
                    </span>
                  ),
                },
                {
                  key: 'visitors',
                  header: t.dash.traffic.visitors,
                  align: 'right',
                  sortValue: (d) => d.current?.visitors ?? -1,
                  cell: (d) => (d.current ? formatNumber(d.current.visitors) : '-'),
                },
                {
                  key: 'approached',
                  header: t.dash.traffic.approached,
                  align: 'right',
                  sortValue: (d) => d.current?.approached ?? -1,
                  cell: (d) => (d.current ? formatNumber(d.current.approached) : '-'),
                },
                {
                  key: 'browsing',
                  header: t.dash.traffic.browsing,
                  align: 'right',
                  sortValue: (d) => d.current?.browsing ?? -1,
                  cell: (d) => (d.current ? formatNumber(d.current.browsing) : '-'),
                },
                {
                  key: 'uriage',
                  header: t.dash.traffic.uriageTx,
                  align: 'right',
                  sortValue: (d) => d.uriageTransactions,
                  cell: (d) => formatNumber(d.uriageTransactions),
                },
                {
                  key: 'store',
                  header: t.dash.traffic.storeTx,
                  align: 'right',
                  sortValue: (d) => d.current?.storeUriageTransactions ?? -1,
                  cell: (d) =>
                    d.current?.storeUriageTransactions == null
                      ? '-'
                      : formatNumber(d.current.storeUriageTransactions),
                },
                {
                  key: 'gap',
                  header: t.dash.traffic.gap,
                  cell: (d) => <Gap day={d} />,
                },
                {
                  key: 'trail',
                  header: t.dash.traffic.recorded,
                  sortValue: (d) => d.trail?.recordedAt ?? '',
                  cell: (d) => <Trail day={d} />,
                },
                {
                  key: 'detail',
                  header: t.dash.traffic.revisions,
                  cell: (d) =>
                    d.revisions > 0 ? (
                      <Button size="sm" variant="ghost" onClick={() => setDetail(d)}>
                        {fill(t.dash.traffic.revision, { n: d.revisions })} ·{' '}
                        {t.dash.traffic.detail}
                      </Button>
                    ) : null,
                },
              ]}
            />
            {list.data.truncated ? (
              <p className="text-xs text-muted-foreground">
                {fill(t.dash.traffic.truncated, { n: list.data.days.length })}
              </p>
            ) : null}
          </div>
        ) : null}
      </Panel>
      <RevisionSheet day={detail} onClose={() => setDetail(null)} />
    </div>
  );
}
