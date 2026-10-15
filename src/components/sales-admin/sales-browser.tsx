'use client';

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { ExportButtons } from '@/components/analytics/analytics-screen';
import { FilterBar, useFilters } from '@/components/dashboard/filters';
import { ListShell, SearchBox } from '@/components/master/parts';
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
import { NativeSelect } from '@/components/ui/native-select';
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto } from '@/lib/api-schemas';
import type { SaleDto, SaleSummaryDto } from '@/lib/api-schemas-sales';
import { formatDateTime, formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';
import { cn } from '@/lib/utils';

/** All sales, with filters, detail, void with a reason, and a backdated correction (3.2.8). */
export function SalesBrowser() {
  const state = useFilters('d7');
  const { filters } = state;
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const list = usePagedList<SaleSummaryDto>('/sales', {
    from: filters.from,
    to: filters.to,
    outletId: filters.outletId,
    userId: filters.userId,
    status: status || undefined,
    q: q || undefined,
  });

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.salesBrowser.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            kind="sales"
            params={{ from: filters.from, to: filters.to, outletId: filters.outletId }}
          />
          <Button type="button" variant="outline" onClick={() => setCorrecting(true)}>
            <Plus aria-hidden="true" />
            {t.salesBrowser.correction}
          </Button>
        </div>
      </div>
      <FilterBar state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox placeholder={t.salesBrowser.searchReceipt} onSearch={setQ} />
        <NativeSelect
          aria-label={t.salesBrowser.status}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="w-44"
        >
          <option value="">{t.salesBrowser.allStatus}</option>
          <option value="completed">{t.salesBrowser.completed}</option>
          <option value="voided">{t.history.voided}</option>
        </NativeSelect>
      </div>
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}

      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={q !== '' || status !== ''}
      >
        <ScrollRegion className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[36rem] text-sm tabular-nums">
            <thead className="bg-muted/50 text-left">
              <tr>
                {[
                  t.history.receipt,
                  t.history.time,
                  t.history.outlet,
                  t.salesBrowser.ba,
                  t.analytics.columns.units,
                  t.history.total,
                  t.salesBrowser.status,
                ].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.items.map((s) => (
                <tr key={s.id} className="border-t hover:bg-accent/50">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    <button
                      type="button"
                      className="min-h-10 text-left underline-offset-2 hover:underline"
                      onClick={() => setOpenId(s.id)}
                    >
                      {s.receiptNo}
                    </button>
                  </th>
                  <td className="px-3 py-2">{formatDateTime(new Date(s.createdAt))}</td>
                  <td className="px-3 py-2">{s.outletName}</td>
                  <td className="px-3 py-2">{s.createdByName}</td>
                  <td className="px-3 py-2">{formatNumber(s.units)}</td>
                  <td
                    className={cn(
                      'px-3 py-2 font-semibold',
                      s.status === 'voided' && 'text-muted-foreground line-through',
                    )}
                  >
                    {formatRupiah(s.grandTotal)}
                  </td>
                  <td className="px-3 py-2">
                    {s.status === 'voided' ? (
                      <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
                        {t.history.voided}
                      </span>
                    ) : (
                      t.salesBrowser.completed
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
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
      </ListShell>

      <Sheet open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{t.history.detail}</SheetTitle>
            <SheetDescription>{t.salesBrowser.detailHint}</SheetDescription>
          </SheetHeader>
          {openId && (
            <Detail
              key={openId}
              saleId={openId}
              onChanged={() => {
                setNotice(t.history.voidDone);
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      {correcting && (
        <Correction
          onClose={() => setCorrecting(false)}
          onSaved={() => {
            setCorrecting(false);
            setNotice(t.salesBrowser.corrected);
            list.reload();
          }}
        />
      )}
    </div>
  );
}

function Detail({ saleId, onChanged }: { saleId: string; onChanged: () => void }) {
  const state = useAsync(() => api<SaleDto>('GET', `/sales/${saleId}`), [saleId]);
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === 'loading')
    return <p className="px-4 text-muted-foreground">{t.common.loading}</p>;
  if (state.status === 'error') {
    return (
      <p role="alert" className="px-4 text-danger">
        {describeError(state.error)}
      </p>
    );
  }
  const sale = state.data;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/sales/${saleId}/void`, { body: { reason: reason.trim() } });
      setVoiding(false);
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
      <dl className="grid gap-1 text-sm">
        {(
          [
            [t.history.receipt, sale.receiptNo],
            [t.history.outlet, sale.outletName],
            [t.salesBrowser.ba, sale.createdByName],
            [t.history.time, formatDateTime(new Date(sale.createdAt))],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
        {sale.isBackdated && (
          <div className="rounded-lg bg-warning-soft px-3 py-2">
            {t.salesBrowser.backdated}: {sale.backdatedReason}
          </div>
        )}
        {sale.status === 'voided' && (
          <div className="rounded-lg bg-danger-soft px-3 py-2 text-danger">
            {t.history.reason}: {sale.voidReason}
          </div>
        )}
      </dl>
      <ul className="grid grid-cols-1 gap-2">
        {sale.lines.map((l) => (
          <li key={l.id} className="rounded-xl border p-3 text-sm">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {formatNumber(l.qty)} × {l.name}
              </span>
              <span className="tabular-nums">
                {l.isGift ? t.history.gift : formatRupiah(l.lineTotal)}
              </span>
            </div>
            {l.promotions
              .filter((p) => p.amount > 0)
              .map((p) => (
                <p key={p.promotionId} className="text-xs text-success">
                  {p.name} (-{formatRupiah(p.amount)})
                </p>
              ))}
          </li>
        ))}
      </ul>
      <p className="text-right text-xl font-bold tabular-nums">{formatRupiah(sale.grandTotal)}</p>
      {sale.status === 'completed' && (
        <Button type="button" variant="outline" onClick={() => setVoiding(true)}>
          {t.history.void}
        </Button>
      )}

      <Dialog open={voiding} onOpenChange={setVoiding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.history.voidTitle}</DialogTitle>
            <DialogDescription>{sale.receiptNo}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="spv-void-reason">{t.history.voidReasonLabel}</Label>
            <Input
              id="spv-void-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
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
              onClick={confirm}
            >
              {t.history.voidConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type CorrectionLine = { productId: string; qty: number };

/** A past sale the BA forgot to record: needs the real date and a reason (4.4). */
function Correction({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const outlets = useAsync(() => apiAll<OutletDto>('/outlets'), []);
  const products = useAsync(() => apiAll<ProductDto>('/products'), []);
  const [outletId, setOutletId] = useState('');
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<CorrectionLine[]>([]);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const body = {
      clientUuid: crypto.randomUUID(),
      outletId,
      lines,
      occurredAt: new Date(`${when}:00+07:00`).toISOString(),
      backdatedReason: reason.trim(),
    };
    try {
      // the server prices the cart; ask it for the total first, as the sell screen would
      const quote = await api<{ grandTotal: number }>('POST', '/promotions/simulate', {
        body: { outletId, at: body.occurredAt, lines },
      });
      await api('POST', '/sales', { body: { ...body, clientGrandTotal: quote.grandTotal } });
      onSaved();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const valid = outletId && when && reason.trim().length >= 3 && lines.length > 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.salesBrowser.correction}</DialogTitle>
          <DialogDescription>{t.salesBrowser.correctionHint}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3">
          <div className="grid gap-1">
            <Label htmlFor="corr-outlet">{t.history.outlet}</Label>
            <NativeSelect
              id="corr-outlet"
              value={outletId}
              onChange={(e) => setOutletId(e.target.value)}
            >
              <option value="">{t.promoAdmin.sim.pickOutlet}</option>
              {(outlets.data ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="corr-when">{t.salesBrowser.when}</Label>
            <Input
              id="corr-when"
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="corr-product">{t.promoAdmin.sim.addProduct}</Label>
            <NativeSelect
              id="corr-product"
              value={pick}
              onChange={(e) => {
                const id = e.target.value;
                setPick('');
                if (id && !lines.some((l) => l.productId === id))
                  setLines([...lines, { productId: id, qty: 1 }]);
              }}
            >
              <option value="">{t.promoAdmin.sim.pickProduct}</option>
              {(products.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.skuCode} {p.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          {lines.map((l) => {
            const p = products.data?.find((x) => x.id === l.productId);
            return (
              <div key={l.productId} className="grid grid-cols-[1fr_5rem_auto] items-center gap-2">
                <span className="truncate text-sm">
                  {p ? `${p.skuCode} ${p.name}` : l.productId}
                </span>
                <Input
                  aria-label={`${t.promoAdmin.sim.qty} ${p?.name ?? ''}`}
                  inputMode="numeric"
                  value={String(l.qty)}
                  onChange={(e) =>
                    setLines(
                      lines.map((x) =>
                        x.productId === l.productId
                          ? {
                              ...x,
                              qty: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1),
                            }
                          : x,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`${t.promoAdmin.remove} ${p?.name ?? ''}`}
                  onClick={() => setLines(lines.filter((x) => x.productId !== l.productId))}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            );
          })}
          <div className="grid gap-1">
            <Label htmlFor="corr-reason">{t.salesBrowser.reason}</Label>
            <Input
              id="corr-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={busy || !valid} onClick={save}>
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
