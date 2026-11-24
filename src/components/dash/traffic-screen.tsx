'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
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
import { competitorTagText } from '@/domain/competitor';
import type { BusinessDate } from '@/domain/dates';
import { api, apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { TrafficDayDto, TrafficListDto } from '@/lib/api-schemas-field';
import { formatBusinessDate, formatDecimal, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { FilterBar } from './filter-bar';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { filterQuery, useFilters } from './use-filters';

const pct = (value: number | null) => (value === null ? '-' : `${formatDecimal(value)}%`);

/**
 * One stage of the funnel (D114): what it is and its figure on one line, its share of the people
 * who came next to it, and a bar as wide as that share under both. The four bars are stacked, so
 * the narrowing from "came in" to "bought" is visible at a glance and each bar sits under its own
 * name (the old layout had four tiles above and four unlabeled bars below).
 */
function Stage({
  label,
  value,
  share,
  of,
  step,
  unavailable = false,
}: {
  label: string;
  value: number;
  /** The figure was never asked in the period (history): shown as "Tidak tersedia", not as 0. */
  unavailable?: boolean;
  share?: number | null;
  /** The number of visitors, the full width of the bar. */
  of: number;
  /** 0 for the first stage: later stages fade a little, so the order reads without a number. */
  step: number;
}) {
  const width = of > 0 && !unavailable ? Math.min(100, (value / of) * 100) : 0;
  return (
    <li className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-sm font-bold">{label}</span>
        <span className="flex items-baseline gap-2">
          {share !== undefined ? (
            <span className="num text-xs font-semibold text-muted-foreground">
              {share === null ? '-' : fill(t.dash.traffic.ofVisitors, { pct: pct(share) })}
            </span>
          ) : null}
          {unavailable ? (
            <span
              className="text-sm font-semibold text-muted-foreground"
              title={t.dash.traffic.browsingNaHint}
            >
              {t.dash.traffic.browsingNa}
            </span>
          ) : (
            <span className="num text-xl font-bold">{formatNumber(value)}</span>
          )}
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted clay-inset" aria-hidden="true">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
          style={{ width: `${width}%`, opacity: 1 - step * 0.17 }}
        />
      </div>
    </li>
  );
}

/** The gap between what the cashier counted and what the DA logged, in words and a tag. */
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
    <span className="num grid w-max gap-0.5 whitespace-nowrap">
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
              browsing: number | null;
              storeUriageTransactions: number | null;
              note: string | null;
              stockOutNote: string | null;
              competitorTags: string[];
              competitorActivity: string | null;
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
                      <dd title={r.browsing === null ? t.dash.traffic.browsingNaHint : undefined}>
                        {r.browsing === null ? t.dash.traffic.browsingNa : formatNumber(r.browsing)}
                      </dd>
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
                  {r.stockOutNote ? (
                    <p className="text-sm">
                      <span className="text-xs text-muted-foreground">
                        {t.dash.traffic.stockOutNote}:{' '}
                      </span>
                      {r.stockOutNote}
                    </p>
                  ) : null}
                  {r.competitorTags.length > 0 ? (
                    <p className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className="text-xs text-muted-foreground">
                        {t.dash.traffic.competitorTags}:
                      </span>
                      {r.competitorTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-warm-soft px-2.5 py-0.5 text-xs font-bold text-warm"
                        >
                          {competitorTagText(tag)}
                        </span>
                      ))}
                    </p>
                  ) : null}
                  {r.competitorActivity ? (
                    <p className="text-sm">
                      <span className="text-xs text-muted-foreground">
                        {t.dash.traffic.competitorActivity}:{' '}
                      </span>
                      {r.competitorActivity}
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
      <PageHeader
        title={t.dash.traffic.title}
        description={t.dash.traffic.hint}
        actions={
          canExport ? (
            <Button variant="outline" onClick={download} loading={downloading}>
              <Download className="size-4" aria-hidden="true" />
              {downloading ? t.exports.xlsx : t.dash.traffic.export}
            </Button>
          ) : null
        }
      />
      <FilterBar filters={filters} onChange={update} defaultPreset="7d" />

      <Panel
        title={t.dash.traffic.funnel}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.traffic.loadFailed}
      >
        {f ? (
          <div className="grid gap-4">
            <ol className="grid gap-4">
              <Stage label={t.dash.traffic.visitors} value={f.visitors} of={f.visitors} step={0} />
              <Stage
                label={t.dash.traffic.approached}
                value={f.approached}
                share={f.approachRate}
                of={f.visitors}
                step={1}
              />
              <Stage
                label={t.dash.traffic.browsing}
                value={f.browsing ?? 0}
                share={f.browsingRate}
                of={f.visitors}
                unavailable={f.browsing === null}
                step={2}
              />
              <Stage
                label={t.dash.traffic.bought}
                value={f.bought}
                share={f.buyingRate}
                of={f.visitors}
                step={3}
              />
            </ol>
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
                  cell: (d) =>
                    d.current ? (
                      d.current.browsing === null ? (
                        <span
                          title={t.dash.traffic.browsingNaHint}
                          className="text-muted-foreground"
                        >
                          {t.dash.traffic.browsingNa}
                        </span>
                      ) : (
                        formatNumber(d.current.browsing)
                      )
                    ) : (
                      '-'
                    ),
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
                  kind: 'actions',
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
