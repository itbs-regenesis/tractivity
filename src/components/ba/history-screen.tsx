'use client';

import { CalendarDays, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { HistoryDayDto, SaleDto, ShiftDetailDto } from '@/lib/api-schemas-work';
import { formatBusinessDate, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

type Page = { items: HistoryDayDto[]; nextBefore: string | null };

function DayDetail({ day, onClose }: { day: HistoryDayDto; onClose: () => void }) {
  const detail = useAsync(
    () =>
      Promise.all([
        api<ShiftDetailDto>('GET', `/shifts/${day.shiftId}`),
        api<{ items: SaleDto[] }>('GET', '/sales', {
          query: { from: day.businessDate, to: day.businessDate, limit: 100 },
        }),
      ]),
    [day.shiftId],
  );
  const [voiding, setVoiding] = useState<SaleDto | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function voidIt() {
    if (!voiding || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/sales/${voiding.id}/void`, { body: { reason: reason.trim() } });
      setVoiding(null);
      setReason('');
      detail.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const sum = (rows: Array<{ qty: number }>) => rows.reduce((s, r) => s + r.qty, 0);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t.ba.history.detailTitle}</SheetTitle>
          <SheetDescription>
            {formatBusinessDate(day.businessDate)}, {day.outletName}
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-4 px-4 pb-6">
          {detail.status === 'loading' ? <Skeleton className="h-32 w-full rounded-xl" /> : null}
          {detail.status === 'error' ? (
            <ErrorState title={t.ba.history.loadFailed} onRetry={detail.reload} />
          ) : null}
          {detail.status === 'ready' ? (
            <>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-secondary px-3 py-2">
                  <dt className="text-xs text-secondary-foreground">{t.ba.history.stockOpening}</dt>
                  <dd className="num text-lg font-semibold">
                    {detail.data[0].opening.length
                      ? fill(t.ba.history.units, { n: formatNumber(sum(detail.data[0].opening)) })
                      : t.ba.history.stockEmpty}
                  </dd>
                </div>
                <div className="rounded-xl bg-secondary px-3 py-2">
                  <dt className="text-xs text-secondary-foreground">{t.ba.history.stockClosing}</dt>
                  <dd className="num text-lg font-semibold">
                    {detail.data[0].closing.length
                      ? fill(t.ba.history.units, { n: formatNumber(sum(detail.data[0].closing)) })
                      : t.ba.history.stockEmpty}
                  </dd>
                </div>
              </dl>
              <h3 className="font-semibold">{t.ba.history.sales}</h3>
              {detail.data[1].items.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.ba.history.noSales}</p>
              ) : (
                <ul className="grid gap-2">
                  {detail.data[1].items.map((sale) => (
                    <li
                      key={sale.id}
                      className="grid gap-1 rounded-2xl border border-border bg-card px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-sm text-muted-foreground">
                          {formatTime(new Date(sale.serverTime))}
                        </span>
                        {sale.voidedAt ? (
                          <Badge variant="outline">{t.ba.history.voided}</Badge>
                        ) : null}
                      </div>
                      <ul className={sale.voidedAt ? 'text-sm line-through opacity-60' : 'text-sm'}>
                        {sale.items.map((i) => (
                          <li key={i.productId} className="num">
                            {i.qty} x {i.productName}
                          </li>
                        ))}
                      </ul>
                      {sale.voidedAt ? (
                        <p className="text-xs text-muted-foreground">
                          {fill(t.ba.history.voidedReason, { reason: sale.voidReason ?? '' })}
                        </p>
                      ) : null}
                      {!sale.voidedAt &&
                      sale.businessDate === day.businessDate &&
                      day.businessDate === todayIso() ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-1 h-12 w-fit"
                          onClick={() => setVoiding(sale)}
                        >
                          {t.ba.history.void}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
      </SheetContent>

      <Dialog open={voiding !== null} onOpenChange={(open) => !open && setVoiding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.ba.history.voidTitle}</DialogTitle>
            <DialogDescription>{t.ba.history.voidHint}</DialogDescription>
          </DialogHeader>
          <label className="grid gap-2 text-sm font-medium">
            {t.ba.history.voidReason}
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t.ba.history.voidReasonPlaceholder}
              rows={3}
            />
          </label>
          {error ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoiding(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={voidIt}
            >
              {t.ba.history.voidConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}

import { businessDateOf } from '@/domain/dates';

const todayIso = () => businessDateOf(new Date());

export function HistoryScreen() {
  const [pages, setPages] = useState<Page[]>([]);
  const [more, setMore] = useState(false);
  const first = useAsync(() => api<Page>('GET', '/history', { query: { limit: 30 } }), []);
  const [selected, setSelected] = useState<HistoryDayDto | null>(null);

  if (first.status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    );
  }
  if (first.status === 'error')
    return <ErrorState title={t.ba.history.loadFailed} onRetry={first.reload} />;

  const all = [first.data, ...pages];
  const items = all.flatMap((p) => p.items);
  const last = all[all.length - 1];

  async function loadMore() {
    if (!last?.nextBefore) return;
    setMore(true);
    try {
      const next = await api<Page>('GET', '/history', {
        query: { limit: 30, before: last.nextBefore },
      });
      setPages((p) => [...p, next]);
    } finally {
      setMore(false);
    }
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-bold tracking-tight">{t.ba.history.title}</h1>
      {items.length === 0 ? (
        <EmptyState icon={CalendarDays} title={t.ba.history.empty} body={t.ba.history.emptyHint} />
      ) : (
        <ul className="grid gap-2">
          {items.map((day) => (
            <li key={day.shiftId}>
              <button
                type="button"
                onClick={() => setSelected(day)}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition-colors duration-150 active:bg-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {formatBusinessDate(day.businessDate)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {day.outletName}
                  </span>
                </span>
                <span className="num text-right text-sm">
                  <span className="block font-semibold">
                    {fill(t.ba.history.units, { n: formatNumber(day.units) })}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {fill(t.ba.history.transactions, { n: formatNumber(day.transactions) })}
                  </span>
                </span>
                <Badge variant={day.status === 'OPEN' ? 'secondary' : 'outline'}>
                  {day.status === 'OPEN' ? t.ba.history.open : t.ba.history.closed}
                </Badge>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {last?.nextBefore ? (
        <Button variant="outline" size="lg" disabled={more} onClick={loadMore}>
          {t.common.loadMore}
        </Button>
      ) : null}
      {selected ? <DayDetail day={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
