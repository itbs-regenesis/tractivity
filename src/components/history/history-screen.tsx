'use client';

import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { ListShell } from '@/components/master/parts';
import { ReturnRequestDialog, VoidRequestDialog } from '@/components/requests/sale-request-dialogs';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { SaleDto, SaleSummaryDto } from '@/lib/api-schemas-sales';
import { formatDate, formatDateTime, formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';
import { cn } from '@/lib/utils';

const NO_QUERY = {};

/** "Hari ini", "Kemarin", or the date, for a business date (Asia/Jakarta). */
function dayLabel(businessDate: string, todayDate: string): string {
  if (businessDate === todayDate) return t.history.today;
  const yesterday = new Date(`${todayDate}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (businessDate === yesterday.toISOString().slice(0, 10)) return t.history.yesterday;
  return formatDate(new Date(`${businessDate}T12:00:00+07:00`));
}

/** The BA's own sales by day (3.1.7), a detail sheet, and the void inside the window. */
export function HistoryScreen({ todayDate }: { todayDate: string }) {
  const list = usePagedList<SaleSummaryDto>('/sales', NO_QUERY);
  const [openId, setOpenId] = useState<string | null>(null);

  const groups: Array<{ date: string; sales: SaleSummaryDto[] }> = [];
  for (const sale of list.items) {
    const last = groups[groups.length - 1];
    if (last && last.date === sale.businessDate) last.sales.push(sale);
    else groups.push({ date: sale.businessDate, sales: [sale] });
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.history.title}</h1>
      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={false}
      >
        <div className="grid grid-cols-1 gap-4">
          {groups.map((group) => (
            <section
              key={group.date}
              aria-label={dayLabel(group.date, todayDate)}
              className="grid grid-cols-1 gap-2"
            >
              <h2 className="text-sm font-semibold text-muted-foreground">
                {dayLabel(group.date, todayDate)}
              </h2>
              <ul className="grid grid-cols-1 gap-2">
                {group.sales.map((sale) => (
                  <li key={sale.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(sale.id)}
                      className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <ReceiptText
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold tabular-nums">
                          {sale.receiptNo}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {formatDateTime(new Date(sale.createdAt))} ·{' '}
                          {t.history.pieces.replace('{n}', formatNumber(sale.units))}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            sale.status === 'voided' && 'text-muted-foreground line-through',
                          )}
                        >
                          {formatRupiah(sale.grandTotal)}
                        </span>
                        {sale.status === 'voided' && (
                          <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
                            {t.history.voided}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {list.hasMore && (
            <Button
              type="button"
              variant="outline"
              disabled={list.loadingMore}
              onClick={() => list.loadMore()}
            >
              {t.history.loadMore}
            </Button>
          )}
        </div>
      </ListShell>
      <SaleDetail saleId={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />
    </div>
  );
}

function SaleDetail({
  saleId,
  onClose,
  onChanged,
}: {
  saleId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  return (
    <Sheet open={saleId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh]">
        <SheetHeader>
          <SheetTitle>{t.history.detail}</SheetTitle>
          <SheetDescription>{t.history.voidHint.replace('{n}', '30')}</SheetDescription>
        </SheetHeader>
        {saleId && <SaleBody key={saleId} saleId={saleId} onChanged={onChanged} />}
      </SheetContent>
    </Sheet>
  );
}

function SaleBody({ saleId, onChanged }: { saleId: string; onChanged: () => void }) {
  const state = useAsync(() => api<SaleDto>('GET', `/sales/${saleId}`), [saleId]);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [asking, setAsking] = useState<'void' | 'return' | null>(null);
  const [asked, setAsked] = useState<string | null>(null);

  if (state.status === 'loading') {
    return <p className="px-4 pb-6 text-muted-foreground">{t.common.loading}</p>;
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="px-4 pb-6 text-danger">
        {describeError(state.error)}
      </p>
    );
  }
  const sale = state.data;

  async function confirmVoid() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/sales/${saleId}/void`, { body: { reason: reason.trim() } });
      setVoiding(false);
      setDone(true);
      state.reload();
      onChanged();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pb-6">
      <dl className="grid grid-cols-1 gap-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t.history.receipt}</dt>
          <dd className="font-semibold tabular-nums">{sale.receiptNo}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t.history.outlet}</dt>
          <dd className="text-right">{sale.outletName}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t.history.time}</dt>
          <dd>{formatDateTime(new Date(sale.createdAt))}</dd>
        </div>
        {sale.status === 'voided' && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.history.reason}</dt>
            <dd className="text-right text-danger">{sale.voidReason}</dd>
          </div>
        )}
      </dl>

      <ul className="grid grid-cols-1 gap-2">
        {sale.lines.map((line) => (
          <li key={line.id} className="rounded-xl border bg-card p-3">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {formatNumber(line.qty)} × {line.name}
              </span>
              <span className="font-semibold tabular-nums">
                {line.isGift ? t.history.gift : formatRupiah(line.lineTotal)}
              </span>
            </div>
            {line.promotions
              .filter((p) => p.amount > 0)
              .map((p) => (
                <p key={p.promotionId} className="text-xs text-success">
                  {p.name} (-{formatRupiah(p.amount)})
                </p>
              ))}
          </li>
        ))}
      </ul>

      <dl className="grid grid-cols-1 gap-1 tabular-nums">
        <div className="flex justify-between text-muted-foreground">
          <dt>{t.history.subtotal}</dt>
          <dd>{formatRupiah(sale.grossSubtotal)}</dd>
        </div>
        {sale.discountTotal > 0 && (
          <div className="flex justify-between text-success">
            <dt>{t.history.discount}</dt>
            <dd>-{formatRupiah(sale.discountTotal)}</dd>
          </div>
        )}
        <div className="flex justify-between text-xl font-bold">
          <dt>{t.history.total}</dt>
          <dd>{formatRupiah(sale.grandTotal)}</dd>
        </div>
      </dl>

      {done && (
        <p role="status" className="text-sm font-medium text-success">
          {t.history.voidDone}
        </p>
      )}
      {sale.status === 'completed' && sale.canVoid && (
        <Button type="button" variant="outline" onClick={() => setVoiding(true)}>
          {t.history.void}
        </Button>
      )}
      {asked && (
        <p role="status" className="text-sm font-medium text-success">
          {asked}
        </p>
      )}
      {sale.status === 'completed' && !sale.canVoid && (
        <>
          <p className="text-sm text-muted-foreground">{t.history.cannotVoid}</p>
          <Button type="button" variant="outline" onClick={() => setAsking('void')}>
            {t.requests.newVoid}
          </Button>
        </>
      )}
      {sale.status === 'completed' && (
        <Button type="button" variant="outline" onClick={() => setAsking('return')}>
          {t.requests.newReturn}
        </Button>
      )}
      <VoidRequestDialog
        sale={sale}
        open={asking === 'void'}
        onOpenChange={(open) => setAsking(open ? 'void' : null)}
        onDone={setAsked}
      />
      <ReturnRequestDialog
        sale={sale}
        open={asking === 'return'}
        onOpenChange={(open) => setAsking(open ? 'return' : null)}
        onDone={setAsked}
      />

      <Dialog open={voiding} onOpenChange={setVoiding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.history.voidTitle}</DialogTitle>
            <DialogDescription>{t.sell.undoHint}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2">
            <Label htmlFor="history-void-reason">{t.history.voidReasonLabel}</Label>
            <Input
              id="history-void-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={300}
            />
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVoiding(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={confirmVoid}
            >
              {t.history.voidConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
