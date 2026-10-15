'use client';

import { Plus } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Field, FORM_SHEET, ListShell, LoadMore } from '@/components/master/parts';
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
import type { OutletDto, PriceDto, ProductDto } from '@/lib/api-schemas';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';

/** "2026-11-01T08:00" typed in a datetime field means Jakarta time, whatever the phone's zone is. */
export function jakartaInputToIso(value: string): string {
  return new Date(`${value}:00+07:00`).toISOString();
}

export function PricesPanel() {
  const refs = useAsync(async () => {
    const [outlets, products] = await Promise.all([
      apiAll<OutletDto>('/outlets', { includeInactive: 'true' }),
      apiAll<ProductDto>('/products'),
    ]);
    return { outlets, products };
  }, []);
  const [outletId, setOutletId] = useState('');
  const list = usePagedList<PriceDto>(
    '/outlet-prices',
    { outletId: outletId || undefined, limit: 50 },
    outletId !== '',
  );
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<PriceDto | null>(null);

  const productName = useMemo(
    () => new Map((refs.data?.products ?? []).map((p) => [p.id, `${p.skuCode} · ${p.name}`])),
    [refs.data],
  );
  const basePrice = useMemo(
    () => new Map((refs.data?.products ?? []).map((p) => [p.id, p.basePrice])),
    [refs.data],
  );

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t.master.prices.hint}</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <NativeSelect
            value={outletId}
            onChange={(e) => setOutletId(e.target.value)}
            aria-label={t.master.prices.outlet}
          >
            <option value="">{t.master.prices.outlet}</option>
            {refs.data?.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.code})
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="button" onClick={() => setAdding(true)} disabled={!outletId || !refs.data}>
          <Plus aria-hidden="true" />
          {t.master.add}
        </Button>
      </div>

      {!outletId ? (
        <div className="rounded-xl border border-dashed px-4 py-12 text-center text-muted-foreground">
          {t.master.prices.pickOutlet}
        </div>
      ) : (
        <ListShell
          status={list.status}
          onRetry={list.reload}
          isEmpty={list.items.length === 0}
          searching={false}
        >
          <ScrollRegion className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="border-b bg-muted text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">{t.master.prices.product}</th>
                  <th className="px-4 py-3 text-right font-medium">{t.master.prices.price}</th>
                  <th className="px-4 py-3 font-medium">{t.master.prices.from}</th>
                  <th className="px-4 py-3 font-medium">{t.master.prices.to}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {list.items.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      {productName.get(p.productId) ?? p.productId}
                      <span className="block text-xs text-muted-foreground">
                        {t.master.prices.basePrice} {formatRupiah(basePrice.get(p.productId) ?? 0)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(p.price)}</td>
                    <td className="px-4 py-3">{formatDateTime(new Date(p.validFrom))}</td>
                    <td className="px-4 py-3">
                      {p.validTo ? formatDateTime(new Date(p.validTo)) : t.master.prices.openEnded}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setEnding(p)}>
                        {t.master.prices.endRange}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onClick={list.loadMore} />
        </ListShell>
      )}

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent className={FORM_SHEET}>
          {adding && refs.data && (
            <PriceForm
              outletId={outletId}
              products={refs.data.products}
              onSaved={() => {
                setAdding(false);
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <EndDialog
        price={ending}
        onClose={() => setEnding(null)}
        onSaved={() => {
          setEnding(null);
          list.reload();
        }}
      />
    </div>
  );
}

function PriceForm({
  outletId,
  products,
  onSaved,
}: {
  outletId: string;
  products: ProductDto[];
  onSaved: () => void;
}) {
  const [productId, setProductId] = useState('');
  const [price, setPrice] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{1,9}$/.test(price)) {
      setError(t.master.import.codes.bad_price);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/outlet-prices', {
        body: {
          outletId,
          productId,
          price: Number(price),
          validFrom: jakartaInputToIso(from),
          validTo: to ? jakartaInputToIso(to) : null,
        },
      });
      onSaved();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-4 px-4 pb-6">
      <SheetHeader className="px-0">
        <SheetTitle>{t.master.prices.newTitle}</SheetTitle>
        <SheetDescription>{t.master.prices.hint}</SheetDescription>
      </SheetHeader>
      <Field label={t.master.prices.product}>
        {(p) => (
          <NativeSelect
            {...p}
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            required
          >
            <option value="" />
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.skuCode} · {product.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label={`${t.master.prices.price} (Rp)`}>
        {(p) => (
          <Input
            {...p}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="numeric"
            required
          />
        )}
      </Field>
      <Field label={`${t.master.prices.from} (WIB)`}>
        {(p) => (
          <Input
            {...p}
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        )}
      </Field>
      <Field label={`${t.master.prices.to} (WIB)`} hint={t.master.prices.openEnded}>
        {(p) => (
          <Input {...p} type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        )}
      </Field>
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy || !productId}>
        {busy ? t.master.saving : t.master.save}
      </Button>
    </form>
  );
}

function EndDialog({
  price,
  onClose,
  onSaved,
}: {
  price: PriceDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!price) return;
    setBusy(true);
    setError(null);
    try {
      await api('PATCH', `/outlet-prices/${price.id}`, {
        body: { validTo: jakartaInputToIso(to) },
      });
      setTo('');
      onSaved();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <Dialog open={price !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={confirm} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t.master.prices.endTitle}</DialogTitle>
            <DialogDescription>{price ? formatRupiah(price.price) : ''}</DialogDescription>
          </DialogHeader>
          <Field label={`${t.master.prices.to} (WIB)`}>
            {(p) => (
              <Input
                {...p}
                type="datetime-local"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                required
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t.master.cancel}
            </Button>
            <Button type="submit" disabled={busy || !to}>
              {busy ? t.master.saving : t.master.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
