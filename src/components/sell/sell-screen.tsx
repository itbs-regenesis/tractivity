'use client';

import { CheckCircle2, ShoppingBag, Store, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { SearchBox } from '@/components/master/parts';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { priceCart } from '@/domain/promo/engine';
import type { CartLine, PricingResult } from '@/domain/promo/types';
import { ApiError, api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { CatalogDto, SaleDto } from '@/lib/api-schemas-sales';
import { newClientUuid } from '@/lib/client-uuid';
import { formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { explain } from '@/lib/i18n/promo';
import { hydratePromotions } from '@/lib/promo-client';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { Stepper } from './stepper';

type Step = 'cart' | 'confirm';

/**
 * The BA's sell screen (3.1.4). The cart is priced here with the same engine the server uses, so
 * the BA can tell the customer the price straight away; the server re-prices on save, and if it
 * disagrees the BA sees the new total and confirms again (PRICE_CHANGED).
 */
export function SellScreen() {
  const lastGood = useRef<CatalogDto | null>(null);
  const catalogState = useAsync(() => api<CatalogDto>('GET', '/sales/catalog'), []);
  if (catalogState.status === 'ready') lastGood.current = catalogState.data;
  const catalog = lastGood.current;

  const [cart, setCart] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('cart');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<SaleDto | null>(null);
  const clientUuid = useRef(newClientUuid());

  const items = catalog?.items;
  const byId = useMemo(() => new Map((items ?? []).map((item) => [item.productId, item])), [items]);
  const promotions = useMemo(
    () => (catalog ? hydratePromotions(catalog.promotions) : []),
    [catalog],
  );

  const pricing: PricingResult | null = useMemo(() => {
    if (!catalog) return null;
    const lines: CartLine[] = [];
    for (const [productId, qty] of Object.entries(cart)) {
      const item = byId.get(productId);
      if (!item || qty < 1) continue;
      lines.push({
        productId,
        skuCode: item.skuCode,
        name: item.name,
        category: item.category,
        qty,
        unitPrice: item.unitPrice,
      });
    }
    const giftStock: Record<string, number> = {};
    for (const giftId of Object.keys(catalog.giftProducts)) {
      giftStock[giftId] = (byId.get(giftId)?.onHand ?? 0) - (cart[giftId] ?? 0);
    }
    return priceCart({
      outletId: catalog.outletId,
      at: new Date(),
      lines,
      promotions,
      giftStock,
      giftProducts: catalog.giftProducts,
    });
  }, [catalog, cart, byId, promotions]);

  const units = Object.values(cart).reduce((sum, qty) => sum + qty, 0);

  const setQty = useCallback(
    (productId: string, qty: number) => {
      const max = byId.get(productId)?.onHand ?? 0;
      const next = Math.min(Math.max(qty, 0), max);
      setCart((current) => {
        const copy = { ...current };
        if (next < 1) delete copy[productId];
        else copy[productId] = next;
        return copy;
      });
    },
    [byId],
  );

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    if (!needle) return items ?? [];
    return (items ?? []).filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.skuCode.toLowerCase().includes(needle) ||
        (item.barcode ?? '').includes(needle),
    );
  }, [items, query]);

  const addByBarcode = (text: string) => {
    const hit = (items ?? []).find((item) => item.barcode !== null && item.barcode === text.trim());
    if (hit) setQty(hit.productId, (cart[hit.productId] ?? 0) + 1);
    return Boolean(hit);
  };

  async function save() {
    if (!catalog || !pricing) return;
    setSaving(true);
    setProblem(null);
    try {
      const result = await api<{ sale: SaleDto }>('POST', '/sales', {
        body: {
          clientUuid: clientUuid.current,
          outletId: catalog.outletId,
          lines: pricing.lines.map((line) => ({ productId: line.productId, qty: line.qty })),
          clientGrandTotal: pricing.grandTotal,
        },
      });
      clientUuid.current = newClientUuid();
      setSaved(result.sale);
      setCart({});
      setOpen(false);
      setStep('cart');
      catalogState.reload();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PRICE_CHANGED') {
        const fresh = error.details.pricing as { grandTotal?: number } | undefined;
        setProblem(
          `${t.sell.priceChanged}. ${t.sell.priceChangedHint
            .replace('{old}', formatRupiah(pricing.grandTotal))
            .replace('{new}', formatRupiah(fresh?.grandTotal ?? 0))}`,
        );
      } else {
        setProblem(describeError(error));
      }
      setStep('cart');
      // the stock or price on this screen is out of date: fetch it again, keep the cart
      catalogState.reload();
    } finally {
      setSaving(false);
    }
  }

  if (catalogState.status === 'error' && !catalog) {
    if (catalogState.error instanceof ApiError && catalogState.error.code === 'OUTLET_NOT_ACTIVE') {
      return (
        <EmptyState
          icon={Store}
          title={t.outlet.mustChoose}
          body={t.outlet.todayHint}
          action={
            <Button asChild>
              <Link href="/ba/outlet">{t.outlet.chooseTitle}</Link>
            </Button>
          }
        />
      );
    }
    return <ErrorState title={t.sell.loadFailed} onRetry={catalogState.reload} />;
  }
  if (!catalog) {
    return (
      <div
        className="grid grid-cols-1 gap-2"
        role="status"
        aria-busy="true"
        aria-label={t.common.loading}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
    );
  }
  if (!catalog.initialized) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title={t.sell.notInitializedTitle}
        body={t.sell.notInitializedBody}
        action={
          <Button asChild>
            <Link href="/ba/stok">{t.sell.goToStock}</Link>
          </Button>
        }
      />
    );
  }
  if (saved) {
    return (
      <SavedView
        sale={saved}
        onAgain={() => setSaved(null)}
        onUndone={() => catalogState.reload()}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.sell.title}</h1>
      <div className="flex gap-2">
        <SearchBox
          placeholder={t.sell.search}
          onSearch={(value) => {
            if (value && addByBarcode(value)) setQuery('');
            else setQuery(value);
          }}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={ShoppingBag} title={t.sell.noProducts} body={t.sell.noProductsHint} />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {visible.map((item) => {
            const inCart = cart[item.productId] ?? 0;
            const soldOut = item.onHand < 1;
            const low = !soldOut && item.onHand <= catalog.lowStockThreshold;
            return (
              <li key={item.productId}>
                <button
                  type="button"
                  disabled={soldOut || inCart >= item.onHand}
                  onClick={() => setQty(item.productId, inCart + 1)}
                  className={cn(
                    'flex min-h-20 w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors',
                    'hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    inCart > 0 && 'border-primary',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {item.skuCode}
                      {item.variantSize ? ` · ${item.variantSize}` : ''}
                    </span>
                    <span className="block text-base font-semibold tabular-nums">
                      {formatRupiah(item.unitPrice)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
                    {soldOut ? (
                      <span className="rounded-full bg-danger-soft px-2.5 py-1 font-medium text-danger">
                        {t.sell.soldOut}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-1 font-medium',
                          low ? 'bg-warning-soft text-warning' : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {t.sell.left.replace('{n}', formatNumber(item.onHand))}
                      </span>
                    )}
                    {inCart > 0 && (
                      <span className="rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground">
                        {t.sell.inCart.replace('{n}', formatNumber(inCart))}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {units > 0 && pricing && (
        <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-xl px-4">
          <Button
            type="button"
            size="lg"
            className="w-full justify-between shadow-lg"
            onClick={() => {
              setStep('cart');
              setOpen(true);
            }}
          >
            <span>
              {t.sell.viewCart} · {t.sell.items.replace('{n}', formatNumber(units))}
            </span>
            <span className="tabular-nums">{formatRupiah(pricing.grandTotal)}</span>
          </Button>
        </div>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[92dvh]">
          <SheetHeader>
            <SheetTitle>{step === 'cart' ? t.sell.cart : t.sell.confirmTitle}</SheetTitle>
            <SheetDescription>
              {step === 'cart' ? t.sell.emptyHint : t.sell.confirmHint}
            </SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-1 gap-4 px-4">
            {problem && (
              <p
                role="alert"
                className="rounded-lg bg-warning-soft px-4 py-3 text-sm font-medium text-foreground"
              >
                {problem}
              </p>
            )}
            {pricing && pricing.lines.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">{t.sell.empty}</p>
            ) : (
              pricing && (
                <CartLines
                  pricing={pricing}
                  readOnly={step === 'confirm'}
                  stockOf={(productId) => byId.get(productId)?.onHand ?? 0}
                  onQty={setQty}
                />
              )
            )}
            {pricing && <Totals pricing={pricing} />}
          </div>
          <SheetFooter className="px-4 pb-4">
            {step === 'cart' ? (
              <Button
                type="button"
                size="lg"
                disabled={!pricing || pricing.lines.length === 0}
                onClick={() => {
                  setProblem(null);
                  setStep('confirm');
                }}
              >
                {t.sell.next}
              </Button>
            ) : (
              <>
                <Button type="button" size="lg" disabled={saving} onClick={save}>
                  {saving ? t.sell.saving : t.sell.save}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setStep('cart')}
                >
                  {t.sell.backToCart}
                </Button>
              </>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function CartLines({
  pricing,
  readOnly,
  stockOf,
  onQty,
}: {
  pricing: PricingResult;
  readOnly: boolean;
  stockOf: (productId: string) => number;
  onQty: (productId: string, qty: number) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2">
      {pricing.lines.map((line) => (
        <li key={line.productId} className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{line.name}</p>
              <p className="text-sm text-muted-foreground tabular-nums">
                {formatNumber(line.qty)} × {formatRupiah(line.unitPrice)}
              </p>
            </div>
            <div className="text-right tabular-nums">
              {line.lineDiscount + line.basketDiscountAlloc > 0 && (
                <p className="text-sm text-muted-foreground line-through">
                  {formatRupiah(line.subtotal)}
                </p>
              )}
              <p className="font-semibold">{formatRupiah(line.total)}</p>
            </div>
          </div>
          {!readOnly && (
            <div className="flex items-center justify-between">
              <Stepper
                value={line.qty}
                max={stockOf(line.productId)}
                name={line.name}
                onChange={(next) => onQty(line.productId, next)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.sell.remove.replace('{name}', line.name)}
                onClick={() => onQty(line.productId, 0)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          )}
        </li>
      ))}
      {pricing.gifts.map((gift) => (
        <li
          key={`${gift.promotionId}-${gift.productId}`}
          className="flex items-center justify-between rounded-xl border border-dashed bg-success-soft px-3 py-3"
        >
          <span className="font-medium">
            {formatNumber(gift.qty)} × {gift.name}
          </span>
          <span className="font-semibold text-success">{t.sell.gift}</span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ pricing }: { pricing: PricingResult }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {pricing.explanations.length > 0 && (
        <section aria-label={t.sell.promoTitle} className="rounded-xl bg-success-soft px-4 py-3">
          <h3 className="mb-1 text-sm font-semibold text-success">{t.sell.promoTitle}</h3>
          <ul className="grid grid-cols-1 gap-1 text-sm">
            {pricing.explanations.map((item) => (
              <li
                key={`${item.kind}-${item.promotionId}-${'productName' in item ? item.productName : ''}`}
              >
                {explain(item)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <dl className="grid grid-cols-1 gap-1 tabular-nums">
        <div className="flex justify-between text-muted-foreground">
          <dt>{t.sell.subtotal}</dt>
          <dd>{formatRupiah(pricing.grossSubtotal)}</dd>
        </div>
        {pricing.discountTotal > 0 && (
          <div className="flex justify-between text-success">
            <dt>{t.sell.discount}</dt>
            <dd>-{formatRupiah(pricing.discountTotal)}</dd>
          </div>
        )}
        <div className="flex justify-between text-xl font-bold">
          <dt>{t.sell.total}</dt>
          <dd data-testid="cart-total">{formatRupiah(pricing.grandTotal)}</dd>
        </div>
      </dl>
    </div>
  );
}

function SavedView({
  sale,
  onAgain,
  onUndone,
}: {
  sale: SaleDto;
  onAgain: () => void;
  onUndone: () => void;
}) {
  const [undoOpen, setUndoOpen] = useState(false);
  const [reason, setReason] = useState<string>(t.sell.undoReasonDefault);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const [canUndo, setCanUndo] = useState(sale.canVoid);

  async function undo() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/sales/${sale.id}/void`, { body: { reason: reason.trim() } });
      setUndone(true);
      setUndoOpen(false);
      onUndone();
    } catch (e) {
      setError(describeError(e));
      if (e instanceof ApiError && e.code === 'VOID_NOT_ALLOWED') setCanUndo(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid grid-cols-1 gap-4" aria-labelledby="saved-title">
      <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-8 text-center">
        <CheckCircle2 className="size-14 text-success" aria-hidden="true" />
        <h1 id="saved-title" className="text-2xl font-bold">
          {undone ? t.sell.undone : t.sell.savedTitle}
        </h1>
        <p className="text-sm text-muted-foreground">{t.sell.receipt}</p>
        <p className="text-lg font-semibold tabular-nums" data-testid="receipt-no">
          {sale.receiptNo}
        </p>
        <p className="text-3xl font-bold tabular-nums">{formatRupiah(sale.grandTotal)}</p>
        {sale.discountTotal > 0 && (
          <p className="text-sm text-success">
            {t.sell.discount} {formatRupiah(sale.discountTotal)}
          </p>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}
      <Button type="button" size="lg" onClick={onAgain}>
        {t.sell.sellAgain}
      </Button>
      {canUndo && !undone && (
        <Button type="button" variant="outline" onClick={() => setUndoOpen(true)}>
          {t.sell.undo}
        </Button>
      )}

      <Dialog open={undoOpen} onOpenChange={setUndoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.sell.undoTitle}</DialogTitle>
            <DialogDescription>{t.sell.undoHint}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2">
            <Label htmlFor="undo-reason">{t.sell.undoReason}</Label>
            <Input
              id="undo-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={300}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setUndoOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={undo}
            >
              {t.sell.undoConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
