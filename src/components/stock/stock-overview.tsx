'use client';

import { useState } from 'react';
import { ListShell } from '@/components/master/parts';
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
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type {
  LedgerRowDto,
  RestockSuggestionsDto,
  StockMatrixDto,
} from '@/lib/api-schemas-analytics';
import { formatDateTime, formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';
import { cn } from '@/lib/utils';
import { SpvStockScreen } from './spv-stock-screen';

/** Stock for the supervisor (3.2.3): the matrix, restock suggestions, and one outlet's detail. */
export function StockOverview() {
  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.stock.title}</h1>
      <Tabs defaultValue="matrix">
        <TabsList className="flex-wrap">
          <TabsTrigger value="matrix">{t.stockAdmin.matrix}</TabsTrigger>
          <TabsTrigger value="restock">{t.stockAdmin.restock}</TabsTrigger>
          <TabsTrigger value="outlet">{t.stockAdmin.perOutlet}</TabsTrigger>
        </TabsList>
        <TabsContent value="matrix">
          <Matrix />
        </TabsContent>
        <TabsContent value="restock">
          <Restock />
        </TabsContent>
        <TabsContent value="outlet">
          <SpvStockScreen />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Matrix() {
  const state = useAsync(() => api<StockMatrixDto>('GET', '/analytics/stock-matrix'), []);
  const [cell, setCell] = useState<{ outletId: string; productId: string } | null>(null);
  const data = state.data;
  const onHand = new Map(
    (data?.cells ?? []).map((c) => [`${c.outletId}:${c.productId}`, c.onHand]),
  );

  return (
    <ListShell
      status={state.status}
      onRetry={state.reload}
      isEmpty={state.status === 'ready' && (data?.products.length ?? 0) === 0}
      searching={false}
    >
      {data && (
        <div className="grid grid-cols-1 gap-2">
          <p className="text-xs text-muted-foreground">
            {t.stockAdmin.matrixHint.replace('{n}', String(data.lowStockThreshold))}
          </p>
          <ScrollRegion className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[40rem] text-sm tabular-nums">
              <caption className="sr-only">{t.stockAdmin.matrix}</caption>
              <thead className="bg-muted/50">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 bg-muted/50 px-3 py-2 text-left font-medium"
                  >
                    {t.analytics.columns.name}
                  </th>
                  {data.outlets.map((o) => (
                    <th key={o.id} scope="col" className="px-2 py-2 font-medium" title={o.name}>
                      {o.code.replace('GRD-', '')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.products.map((p) => (
                  <tr key={p.id} className="border-t">
                    <th
                      scope="row"
                      className="sticky left-0 bg-card px-3 py-1 text-left font-medium"
                    >
                      <span className="block max-w-48 truncate">{p.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">{p.skuCode}</span>
                    </th>
                    {data.outlets.map((o) => {
                      const value = onHand.get(`${o.id}:${p.id}`);
                      const known = o.initialized && value !== undefined;
                      const out = known && value === 0;
                      const low = known && value > 0 && value <= data.lowStockThreshold;
                      return (
                        <td key={o.id} className="p-0.5 text-center">
                          {o.initialized ? (
                            <button
                              type="button"
                              aria-label={`${p.name}, ${o.name}: ${value ?? 0}`}
                              onClick={() => setCell({ outletId: o.id, productId: p.id })}
                              className={cn(
                                'min-h-10 w-full min-w-10 rounded font-medium',
                                out && 'bg-danger-soft text-danger',
                                low && 'bg-warning-soft text-warning',
                                !out && !low && 'hover:bg-accent',
                              )}
                            >
                              {formatNumber(value ?? 0)}
                            </button>
                          ) : (
                            <span className="text-muted-foreground" title={t.stockAdmin.uncounted}>
                              –
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </div>
      )}
      <Sheet open={cell !== null} onOpenChange={(open) => !open && setCell(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{t.stockAdmin.ledger}</SheetTitle>
            <SheetDescription>
              {data?.products.find((p) => p.id === cell?.productId)?.name} ·{' '}
              {data?.outlets.find((o) => o.id === cell?.outletId)?.name}
            </SheetDescription>
          </SheetHeader>
          {cell && <Ledger key={`${cell.outletId}:${cell.productId}`} {...cell} />}
        </SheetContent>
      </Sheet>
    </ListShell>
  );
}

function Ledger({ outletId, productId }: { outletId: string; productId: string }) {
  const list = usePagedList<LedgerRowDto>('/stock/ledger', { outletId, productId });
  return (
    <div className="px-4 pb-6">
      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={false}
      >
        <ul className="grid grid-cols-1 gap-2">
          {list.items.map((m) => (
            <li key={m.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  {t.stockAdmin.movement[m.type as keyof typeof t.stockAdmin.movement] ?? m.type}
                </span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    m.qtyDelta < 0 ? 'text-danger' : 'text-success',
                  )}
                >
                  {m.qtyDelta > 0 ? '+' : ''}
                  {formatNumber(m.qtyDelta)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(new Date(m.at))} · {m.byName} · {t.stockAdmin.balanceAfter}{' '}
                {formatNumber(m.balanceAfter)}
              </p>
              {m.reason && <p className="text-xs">{m.reason}</p>}
            </li>
          ))}
        </ul>
        {list.hasMore && (
          <Button
            type="button"
            variant="outline"
            disabled={list.loadingMore}
            onClick={() => list.loadMore()}
            className="mt-2"
          >
            {t.history.loadMore}
          </Button>
        )}
      </ListShell>
    </div>
  );
}

function Restock() {
  const state = useAsync(() => api<RestockSuggestionsDto>('GET', '/analytics/restock'), []);
  const [target, setTarget] = useState<RestockSuggestionsDto['items'][number] | null>(null);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function post() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/stock/direct', {
        body: {
          kind: 'restock',
          outletId: target.outletId,
          reason: reason.trim(),
          items: [{ productId: target.productId, qty: Number(qty) }],
        },
      });
      setTarget(null);
      setNotice(t.spvStock.done);
      state.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-xs text-muted-foreground">
        {t.stockAdmin.restockHint
          .replace('{days}', String(state.data?.coverThresholdDays ?? 3))
          .replace('{n}', String(state.data?.lowStockThreshold ?? 2))}
      </p>
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}
      <ListShell
        status={state.status}
        onRetry={state.reload}
        isEmpty={state.status === 'ready' && (state.data?.items.length ?? 0) === 0}
        searching={false}
      >
        <ScrollRegion className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[36rem] text-sm tabular-nums">
            <thead className="bg-muted/50 text-left">
              <tr>
                {[
                  t.analytics.columns.name,
                  t.history.outlet,
                  t.analytics.columns.onHand,
                  t.stockAdmin.sold14,
                  t.analytics.columns.cover,
                  t.stockAdmin.suggested,
                  '',
                ].map((h) => (
                  <th key={h || 'actions'} scope="col" className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.data?.items.map((i) => (
                <tr key={`${i.outletId}-${i.productId}`} className="border-t">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {i.name}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {i.skuCode}
                    </span>
                  </th>
                  <td className="px-3 py-2">{i.outletName}</td>
                  <td className={cn('px-3 py-2', i.onHand < 1 && 'font-semibold text-danger')}>
                    {formatNumber(i.onHand)}
                  </td>
                  <td className="px-3 py-2">{formatNumber(i.unitsIn14Days)}</td>
                  <td className="px-3 py-2">
                    {i.coverTenths === null
                      ? t.analytics.infinite
                      : `${Math.trunc(i.coverTenths / 10)},${i.coverTenths % 10}`}
                  </td>
                  <td className="px-3 py-2 font-semibold">{formatNumber(i.suggestedQty)}</td>
                  <td className="px-3 py-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTarget(i);
                        setQty(String(i.suggestedQty));
                        setReason(t.stockAdmin.reasonDefault);
                        setError(null);
                      }}
                    >
                      {t.stockAdmin.makeRestock}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </ListShell>

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.stockAdmin.makeRestock}</DialogTitle>
            <DialogDescription>
              {target?.name} · {target?.outletName}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFor="rs-qty">{t.requests.qty}</Label>
              <Input
                id="rs-qty"
                inputMode="numeric"
                value={qty}
                onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rs-reason">{t.spvStock.reason}</Label>
              <Input
                id="rs-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={busy || Number(qty) < 1 || reason.trim().length < 3}
              onClick={post}
            >
              {t.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
