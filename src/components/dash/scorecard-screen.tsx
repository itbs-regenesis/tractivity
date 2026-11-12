'use client';

import { ClipboardCheck, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import type { BusinessDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import type { ScorecardTrendDto } from '@/lib/api-schemas-ops';
import type { ScorecardDto } from '@/lib/api-schemas-store';
import { formatBusinessDate, formatDateTime, formatDecimal, formatMonth } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { FilterBar } from './filter-bar';
import { BarList, EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { filterQuery, useFilters } from './use-filters';

const a = t.admin.scorecard;

function TrendPanel({ regionId, outletId }: { regionId: string; outletId: string }) {
  const tr = t.admin.trend;
  const data = useAsync(
    () =>
      api<ScorecardTrendDto>('GET', '/scorecards/trend', {
        query: { months: 12, ...(regionId && { regionId }), ...(outletId && { outletId }) },
      }),
    [regionId, outletId],
  );
  const points = data.status === 'ready' ? data.data.points : [];
  return (
    <Panel title={tr.title} status={data.status} onRetry={data.reload} errorTitle={tr.loadFailed}>
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">{tr.hint}</p>
        <BarList
          rows={points.map((p) => ({
            key: p.month,
            label: formatMonth(p.month),
            sublabel: fill(tr.cards, { n: p.cards, stores: p.stores }),
            value: p.averagePercent ?? 0,
          }))}
          format={(value) => `${formatDecimal(value)}%`}
          empty={<EmptyLine title={tr.empty} />}
        />
      </div>
    </Panel>
  );
}

export function ScoreBadge({
  card,
}: {
  card: Pick<ScorecardDto, 'yesCount' | 'yesTotal' | 'scorePercent'>;
}) {
  if (card.yesTotal === 0 || card.scorePercent === null) {
    return <span className="text-muted-foreground">{a.scoreNone}</span>;
  }
  const tone =
    card.scorePercent >= 80
      ? 'bg-success-soft text-success'
      : card.scorePercent >= 50
        ? 'bg-warning-soft text-warning'
        : 'bg-danger-soft text-danger';
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`num rounded-full px-2.5 py-0.5 text-xs font-bold ${tone}`}>
        {Math.round(card.scorePercent)}%
      </span>
      <span className="num text-xs text-muted-foreground">
        {fill(a.scoreText, { yes: card.yesCount, total: card.yesTotal })}
      </span>
    </span>
  );
}

export function ScorecardScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const { filters, update } = useFilters(today, 'month');
  const query = filterQuery(filters);
  const [more, setMore] = useState<ScorecardDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const first = useAsync(
    () => {
      setMore([]);
      setCursor(null);
      return api<{ items: ScorecardDto[]; nextCursor: string | null }>('GET', '/scorecards', {
        query: {
          limit: 50,
          from: query.from,
          to: query.to,
          ...(query.regionId && { regionId: query.regionId }),
          ...(query.outletId && { outletId: query.outletId }),
        },
      });
    },
    [query.from, query.to, query.regionId, query.outletId],
    { pollMs: 60_000 },
  );

  const rows = first.status === 'ready' ? [...first.data.items, ...more] : [];
  const next =
    cursor ?? (first.status === 'ready' && more.length === 0 ? first.data.nextCursor : null);

  async function loadMore() {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api<{ items: ScorecardDto[]; nextCursor: string | null }>(
        'GET',
        '/scorecards',
        {
          query: {
            limit: 50,
            cursor: next,
            from: query.from,
            to: query.to,
            ...(query.regionId && { regionId: query.regionId }),
            ...(query.outletId && { outletId: query.outletId }),
          },
        },
      );
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title={a.title}
        description={a.subtitle}
        actions={
          <>
            {isManager ? (
              <Button asChild variant="outline">
                <Link href="/dasbor/scorecard/template">
                  <Settings2 aria-hidden="true" />
                  {a.template}
                </Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href="/dasbor/scorecard/baru">
                <ClipboardCheck aria-hidden="true" />
                {a.newCard}
              </Link>
            </Button>
          </>
        }
      />
      <FilterBar
        filters={filters}
        onChange={update}
        show={{ region: true, outlet: true, ba: false }}
        defaultPreset="month"
      />
      <TrendPanel regionId={query.regionId ?? ''} outletId={query.outletId ?? ''} />
      <Panel
        title={a.title}
        status={first.status}
        onRetry={first.reload}
        errorTitle={a.loadFailed}
        skeleton="table"
      >
        <div className="grid gap-3">
          <SortableTable<ScorecardDto>
            caption={a.title}
            rows={rows}
            rowKey={(r) => r.id}
            initialSort={{ key: 'date', direction: 'desc' }}
            empty={<EmptyLine title={a.empty} hint={a.emptyHint} />}
            columns={[
              {
                key: 'date',
                header: a.col.date,
                sortValue: (r) => r.recordedAt,
                cell: (r) => (
                  <span className="num whitespace-nowrap">
                    {formatBusinessDate(r.businessDate, 'short')}
                  </span>
                ),
              },
              {
                key: 'store',
                header: a.col.store,
                sortValue: (r) => r.outletName,
                cell: (r) => <span className="font-bold">{r.outletName}</span>,
              },
              {
                key: 'region',
                header: a.col.region,
                sortValue: (r) => r.regionName,
                cell: (r) => r.regionName,
              },
              {
                key: 'by',
                header: a.col.by,
                sortValue: (r) => r.visitedByName,
                cell: (r) => r.visitedByName,
              },
              {
                key: 'score',
                header: a.col.score,
                sortValue: (r) => r.scorePercent ?? -1,
                cell: (r) => <ScoreBadge card={r} />,
              },
              {
                key: 'photos',
                header: a.col.photos,
                align: 'right',
                sortValue: (r) => r.photoCount,
                cell: (r) => <span className="num">{r.photoCount}</span>,
              },
              {
                key: 'recorded',
                header: a.col.recorded,
                sortValue: (r) => r.recordedAt,
                cell: (r) => (
                  <span className="num whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(new Date(r.recordedAt))}
                    {r.late ? ` (${a.col.late})` : ''}
                  </span>
                ),
              },
              {
                key: 'open',
                header: a.col.open,
                cell: (r) => (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dasbor/scorecard/${r.id}`}>{a.col.open}</Link>
                  </Button>
                ),
              },
            ]}
          />
          {next ? (
            <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
              {a.loadMore}
            </Button>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
