'use client';

import { AlertTriangle, Check, Clock, HelpCircle, PackageSearch, TrendingDown } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api-client';
import type {
  StockVisitDetailDto,
  StockVisitDto,
  StockWatchDto,
  StockWatchRowDto,
} from '@/lib/api-schemas-field';
import { formatBusinessDate, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';

type Status = StockWatchRowDto['status'];

const STATUS_STYLE: Record<Status, { tone: string; Icon: typeof Check }> = {
  RESTOCK: { tone: 'bg-danger-soft text-danger', Icon: AlertTriangle },
  LOW: { tone: 'bg-warning-soft text-warning', Icon: TrendingDown },
  OK: { tone: 'bg-success-soft text-success', Icon: Check },
  STALE: { tone: 'bg-muted text-muted-foreground', Icon: Clock },
  NONE: { tone: 'bg-muted text-muted-foreground', Icon: HelpCircle },
};

/** The status as colour, icon and words together, never colour alone. */
export function StatusTag({ status }: { status: Status }) {
  const { tone, Icon } = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        tone,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {t.dash.stock.status[status]}
    </span>
  );
}

function when(days: number | null): string {
  if (days === null) return '';
  return days === 0 ? t.dash.stock.today : fill(t.dash.stock.daysAgo, { n: days });
}

function VisitSheet({ visit, onClose }: { visit: StockVisitDto | null; onClose: () => void }) {
  const detail = useAsync(
    () =>
      visit ? api<StockVisitDetailDto>('GET', `/stock-visits/${visit.id}`) : Promise.resolve(null),
    [visit?.id],
  );
  return (
    <Sheet open={visit !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>
            {t.dash.stock.detailTitle}
            {visit ? `: ${visit.outletName}` : ''}
          </SheetTitle>
          <SheetDescription>
            {visit
              ? `${visit.visitedByName}. ${t.dash.stock.checkedAt} ${formatBusinessDate(visit.businessDate)} ${formatTime(new Date(visit.capturedAt))}, ${t.dash.stock.recordedAt.toLowerCase()} ${formatTime(new Date(visit.recordedAt))}. ${fill(t.dash.stock.lowLevel, { n: visit.lowLevel })}.`
              : ''}
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-3 px-4 pb-6">
          {visit?.note ? (
            <p className="rounded-2xl bg-muted px-3 py-2 text-sm">{visit.note}</p>
          ) : null}
          {detail.status === 'loading' ? (
            <Skeleton className="h-32 w-full rounded-xl" />
          ) : detail.status === 'error' || !detail.data ? (
            <p role="alert" className="text-sm text-danger">
              {t.dash.stock.loadFailed}
            </p>
          ) : (
            <ul className="grid gap-1.5">
              {detail.data.items.map((item) => (
                <li
                  key={item.productId}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-card px-3 py-2 clay-flat"
                >
                  <span className="min-w-0 text-sm">
                    <span className="block text-xs text-muted-foreground">{item.range}</span>
                    <span className="font-medium">{item.productName}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {item.low ? (
                      <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                        {t.dash.stock.lowTag}
                      </span>
                    ) : null}
                    <span className="num text-lg font-bold">{formatNumber(item.qty)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ShopRow({
  row,
  onOpen,
}: {
  row: StockWatchRowDto;
  onOpen: (visit: StockVisitDto) => void;
}) {
  const visit = row.visit;
  const shown = row.lowItems.slice(0, 4);
  return (
    <li className="grid gap-2 rounded-2xl bg-card p-4 clay-flat sm:grid-cols-[1fr_auto] sm:items-start">
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{row.outletName}</p>
          <span className="text-xs text-muted-foreground">{row.regionName}</span>
          <StatusTag status={row.status} />
        </div>
        <p className="text-xs text-muted-foreground">
          {visit
            ? `${fill(t.dash.stock.lastCheck, { when: when(row.daysSince), name: visit.visitedByName })}. ${t.dash.stock.checkedAt} ${formatTime(new Date(visit.capturedAt))}, ${t.dash.stock.recordedAt.toLowerCase()} ${formatTime(new Date(visit.recordedAt))}.`
            : t.dash.stock.statusHint.NONE}
        </p>
        {visit?.note ? <p className="text-sm">{visit.note}</p> : null}
        {shown.length > 0 ? (
          <div className="grid gap-1">
            <p className="text-xs font-medium text-muted-foreground">{t.dash.stock.lowProducts}</p>
            <ul className="flex flex-wrap gap-1.5">
              {shown.map((item) => (
                <li
                  key={item.productName}
                  className="num rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning"
                >
                  {item.productName}: {formatNumber(item.qty)}
                </li>
              ))}
              {row.lowItems.length > shown.length ? (
                <li className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                  {fill(t.dash.stock.moreLow, { n: row.lowItems.length - shown.length })}
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
      {visit ? (
        <Button size="sm" variant="outline" onClick={() => onOpen(visit)}>
          {t.dash.stock.detail}
        </Button>
      ) : null}
    </li>
  );
}

/**
 * Stock of every shop as the supervisors counted it. The shops that need action come first, so
 * the Manager sees at once where to go back to Guardian. The supervisor starts a new count here.
 */
export function StockScreen({ isManager }: { isManager: boolean }) {
  const watch = useAsync(() => api<StockWatchDto>('GET', '/stock-visits/watch'), [], {
    pollMs: 60_000,
  });
  const history = useAsync(
    () => api<{ items: StockVisitDto[] }>('GET', '/stock-visits', { query: { limit: 50 } }),
    [],
  );
  const [open, setOpen] = useState<StockVisitDto | null>(null);

  const rows = watch.status === 'ready' ? watch.data.rows : [];
  const count = (status: Status) => rows.filter((r) => r.status === status).length;
  const urgent = rows.filter((r) => r.status === 'RESTOCK' || r.status === 'LOW');
  const summary =
    rows.length === 0
      ? ''
      : count('RESTOCK') + count('LOW') + count('NONE') === 0
        ? t.dash.stock.summaryAllOk
        : fill(t.dash.stock.summary, {
            restock: count('RESTOCK'),
            low: count('LOW'),
            none: count('NONE'),
          });

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.dash.stock.title}</h1>
          <p className="text-sm text-muted-foreground">
            {isManager ? t.dash.stock.hint : t.dash.stock.hintSpv}
          </p>
        </div>
        <Button asChild size="lg">
          <Link href="/dasbor/stok-toko/cek">
            <PackageSearch className="size-5" aria-hidden="true" />
            {t.dash.stock.newCheck}
          </Link>
        </Button>
      </header>

      <Tabs defaultValue="watch">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="watch">{t.dash.stock.watchTitle}</TabsTrigger>
          <TabsTrigger value="history">{t.dash.stock.historyTitle}</TabsTrigger>
        </TabsList>

        <TabsContent value="watch" className="grid gap-3 pt-4">
          <Panel
            title={summary || t.dash.stock.watchTitle}
            status={watch.status}
            onRetry={watch.reload}
            errorTitle={t.dash.stock.loadFailed}
          >
            {watch.status === 'ready' ? (
              <div className="grid gap-3">
                {rows.length === 0 ? (
                  <EmptyLine title={t.dash.stock.emptyWatch} />
                ) : (
                  <>
                    {urgent.length > 0 ? (
                      <ul className="grid gap-3 rise-list">
                        {urgent.map((row) => (
                          <ShopRow key={row.outletId} row={row} onOpen={setOpen} />
                        ))}
                      </ul>
                    ) : null}
                    {(['STALE', 'OK', 'NONE'] as const).map((status) => {
                      const group = rows.filter((r) => r.status === status);
                      if (group.length === 0) return null;
                      return (
                        <details
                          key={status}
                          open={urgent.length === 0 && status === 'NONE' && group.length <= 12}
                          className="rounded-2xl bg-card clay-flat"
                        >
                          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 py-2 text-sm font-semibold">
                            <StatusTag status={status} />
                            <span className="num text-muted-foreground">{group.length}</span>
                            <span className="text-xs font-normal text-muted-foreground">
                              {t.dash.stock.statusHint[status]}
                            </span>
                          </summary>
                          <ul className="grid divide-y divide-border px-4 pb-2">
                            {group.map((row) => (
                              <li
                                key={row.outletId}
                                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm"
                              >
                                <span className="min-w-0">
                                  <span className="font-medium">{row.outletName}</span>{' '}
                                  <span className="text-xs text-muted-foreground">
                                    {row.regionName}
                                  </span>
                                </span>
                                {row.visit ? (
                                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                    {fill(t.dash.stock.lastCheck, {
                                      when: when(row.daysSince),
                                      name: row.visit.visitedByName,
                                    })}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => row.visit && setOpen(row.visit)}
                                    >
                                      {t.dash.stock.detail}
                                    </Button>
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </details>
                      );
                    })}
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  {fill(t.dash.stock.lowLevel, { n: watch.data.lowLevel })}.{' '}
                  {fill(t.dash.stock.staleRule, { n: watch.data.staleDays })}.
                </p>
              </div>
            ) : null}
          </Panel>
        </TabsContent>

        <TabsContent value="history" className="pt-4">
          <Panel
            title={t.dash.stock.historyTitle}
            status={history.status}
            onRetry={history.reload}
            errorTitle={t.dash.stock.loadFailed}
          >
            {history.status === 'ready' ? (
              <SortableTable<StockVisitDto>
                caption={t.dash.stock.historyTitle}
                rows={history.data.items}
                rowKey={(v) => v.id}
                initialSort={{ key: 'recorded', direction: 'desc' }}
                empty={<EmptyLine title={t.dash.stock.emptyHistory} />}
                columns={[
                  {
                    key: 'recorded',
                    header: t.dash.stock.recordedAt,
                    sortValue: (v) => v.recordedAt,
                    cell: (v) => (
                      <span className="num grid whitespace-nowrap">
                        <span>
                          {formatBusinessDate(v.businessDate, 'short')}{' '}
                          {formatTime(new Date(v.recordedAt))}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {t.dash.stock.checkedAt} {formatTime(new Date(v.capturedAt))}
                        </span>
                      </span>
                    ),
                  },
                  {
                    key: 'outlet',
                    header: t.dash.traffic.outlet,
                    sortValue: (v) => v.outletName,
                    cell: (v) => (
                      <span className="grid">
                        <span className="font-medium">{v.outletName}</span>
                        <span className="text-xs text-muted-foreground">{v.regionName}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'by',
                    header: t.dash.stock.checkedAt,
                    sortValue: (v) => v.visitedByName,
                    cell: (v) => v.visitedByName,
                  },
                  {
                    key: 'items',
                    header: t.dash.stock.detailTitle,
                    align: 'right',
                    sortValue: (v) => v.itemCount,
                    cell: (v) => `${v.lowCount}/${v.itemCount}`,
                  },
                  {
                    key: 'restock',
                    header: t.dash.stock.status.RESTOCK,
                    cell: (v) => (v.restockAdvised ? <StatusTag status="RESTOCK" /> : null),
                  },
                  {
                    key: 'open',
                    header: t.common.actions,
                    cell: (v) => (
                      <Button size="sm" variant="ghost" onClick={() => setOpen(v)}>
                        {t.dash.stock.detail}
                      </Button>
                    ),
                  },
                ]}
              />
            ) : null}
          </Panel>
        </TabsContent>
      </Tabs>
      <VisitSheet visit={open} onClose={() => setOpen(null)} />
    </div>
  );
}
