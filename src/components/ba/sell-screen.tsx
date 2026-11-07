'use client';

import {
  Check,
  Minus,
  PackageOpen,
  Plus,
  Search,
  ShoppingBasket,
  Sunrise,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useEffect, useId, useMemo, useState } from 'react';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { useSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { judgeCustomer } from '@/domain/customer';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ProductDto } from '@/lib/api-schemas';
import { newClientUuid } from '@/lib/client-uuid';
import { formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import type { CustomerPayload } from '@/lib/offline/outbox';
import { cn } from '@/lib/utils';
import { QtyStepper } from './qty-stepper';
import { StickyAction } from './sticky-action';
import { useToday } from './use-today';

type Basket = Record<string, number>;
type Saved = {
  id: string;
  /** The server sale id, once known. */
  saleId: string | null;
  queued: boolean;
  savedAt: number;
  customerName: string | null;
  lines: Array<{ name: string; qty: number }>;
};

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export function SellScreen() {
  const { enqueue, discard } = useSync();
  const { status, today, reload } = useToday();
  const [basket, setBasket] = useState<Basket>({});
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  // The customer is asked first (D99). null = not asked yet for this sale; the BA either fills the
  // name and number or skips, and only then picks products.
  const [customer, setCustomer] = useState<CustomerPayload | null>(null);
  const [nameText, setNameText] = useState('');
  const [phoneText, setPhoneText] = useState('');
  const [fieldError, setFieldError] = useState<{ name?: string; phone?: string }>({});
  const nameId = useId();
  const phoneId = useId();

  useEffect(() => {
    if (!saved) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [saved]);

  const catalogue = today?.catalogue ?? [];
  const ranges = useMemo(() => [...new Set(catalogue.map((p) => p.range))], [catalogue]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogue.filter(
      (p) => (!range || p.range === range) && (q === '' || p.name.toLowerCase().includes(q)),
    );
  }, [catalogue, query, range]);

  if (status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error' || !today)
    return <ErrorState title={t.ba.sell.loadFailed} onRetry={reload} />;

  const shift = today.shift;
  if (!shift) {
    return (
      <EmptyState
        icon={Sunrise}
        title={t.ba.sell.needOpenTitle}
        body={t.ba.sell.needOpenBody}
        action={
          <Button asChild size="lg">
            <Link href="/ba/mulai">{t.ba.sell.needOpenAction}</Link>
          </Button>
        }
      />
    );
  }
  if (shift.status !== 'OPEN') {
    return <EmptyState scene="lock" title={t.ba.sell.closedTitle} body={t.ba.sell.closedBody} />;
  }

  const maxQty = today.limits.maxSaleItemQty;
  const emptyAtOpening = new Set(today.openingZero ?? []);
  const byId = new Map<string, ProductDto>(catalogue.map((p) => [p.id, p]));
  const lines = Object.entries(basket)
    .filter(([, qty]) => qty > 0)
    .map(([productId, qty]) => ({ productId, qty, product: byId.get(productId) }));
  const units = lines.reduce((sum, l) => sum + l.qty, 0);

  const setQty = (productId: string, qty: number) =>
    setBasket((b) => {
      const next = { ...b };
      if (qty <= 0) delete next[productId];
      else next[productId] = Math.min(maxQty, qty);
      return next;
    });

  function submitCustomer(event: FormEvent) {
    event.preventDefault();
    const verdict = judgeCustomer({ name: nameText, phone: phoneText });
    if (!verdict.ok) {
      setFieldError({
        [verdict.problem.field]:
          verdict.problem.field === 'phone'
            ? t.ba.sell.customer.phoneInvalid
            : verdict.problem.message === 'too_long'
              ? t.ba.sell.customer.nameLong
              : t.ba.sell.customer.nameShort,
      });
      return;
    }
    if (verdict.record.declined) return;
    setFieldError({});
    setCustomer({ name: verdict.record.name, phone: verdict.record.phone });
  }

  function skipCustomer() {
    setFieldError({});
    setCustomer({ declined: true });
  }

  function resetCustomer() {
    setCustomer(null);
    setNameText('');
    setPhoneText('');
    setFieldError({});
  }

  async function save() {
    if (lines.length === 0 || busy || !customer) return;
    setBusy(true);
    setError(null);
    const clientUuid = newClientUuid();
    const outcome = await enqueue({
      id: clientUuid,
      kind: 'sale',
      payload: {
        clientUuid,
        clientTime: new Date().toISOString(),
        customer,
        items: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      },
    });
    setBusy(false);
    if (outcome.state === 'failed') {
      setError(outcome.message);
      return;
    }
    setSaved({
      id: clientUuid,
      saleId: outcome.state === 'sent' ? (outcome.saleId ?? null) : null,
      queued: outcome.state === 'queued',
      savedAt: Date.now(),
      customerName: 'name' in customer ? customer.name : null,
      lines: lines.map((l) => ({ name: l.product?.name ?? '', qty: l.qty })),
    });
    setBasket({});
    setViewing(false);
    setCancelNote(null);
    resetCustomer();
  }

  async function cancelSaved() {
    if (!saved || busy) return;
    setBusy(true);
    setCancelNote(null);
    try {
      if (saved.queued) {
        await discard(saved.id); // never reached the server: just remove it
      } else if (saved.saleId) {
        await api('POST', `/sales/${saved.saleId}/void`, { body: {} });
      } else {
        throw new Error('unknown sale');
      }
      setSaved(null);
      setCancelNote(t.ba.sell.cancelDone);
    } catch (e) {
      setCancelNote(
        e instanceof Error && e.message === 'unknown sale'
          ? t.ba.sell.cancelFailed
          : describeError(e),
      );
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    const windowMs = today.limits.cancelWindowMinutes * 60_000;
    const left = saved.savedAt + windowMs - now;
    const canCancel = left > 0;
    return (
      <div className="grid gap-5">
        <div className="grid justify-items-center gap-3 rounded-2xl bg-success-soft px-4 py-8 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-card text-success">
            <Check className="size-9" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-bold text-success">{t.ba.sell.savedTitle}</h1>
          {saved.queued ? <p className="text-sm text-foreground">{t.ba.sell.savedQueued}</p> : null}
          <p className="text-sm text-muted-foreground">
            {saved.customerName
              ? fill(t.ba.sell.customer.savedFor, { name: saved.customerName })
              : t.ba.sell.customer.skipped}
          </p>
          <ul className="grid gap-1 text-sm text-foreground">
            {saved.lines.map((l) => (
              <li key={l.name} className="num">
                {l.qty} x {l.name}
              </li>
            ))}
          </ul>
        </div>
        {cancelNote ? (
          <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            {cancelNote}
          </p>
        ) : null}
        <Button size="lg" className="h-16 text-lg" onClick={() => setSaved(null)}>
          {t.ba.sell.again}
        </Button>
        {canCancel ? (
          <Button variant="outline" size="lg" disabled={busy} onClick={cancelSaved}>
            {t.ba.sell.cancel}
            <span className="num text-xs text-muted-foreground">
              {fill(t.ba.sell.cancelLeft, { time: clock(left) })}
            </span>
          </Button>
        ) : null}
      </div>
    );
  }

  if (!customer) {
    return (
      <form onSubmit={submitCustomer} className="grid gap-5" noValidate>
        {cancelNote ? (
          <p role="status" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">
            {cancelNote}
          </p>
        ) : null}
        <header className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.ba.sell.customer.title}</h1>
          <p className="text-sm text-muted-foreground">{shift.outletName}</p>
        </header>
        <div className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 clay-flat">
          <div className="grid gap-1.5">
            <Label htmlFor={nameId}>{t.ba.sell.customer.name}</Label>
            <Input
              id={nameId}
              value={nameText}
              onChange={(e) => setNameText(e.target.value)}
              placeholder={t.ba.sell.customer.namePlaceholder}
              autoComplete="off"
              autoCapitalize="words"
              maxLength={80}
              aria-invalid={fieldError.name ? true : undefined}
              aria-describedby={fieldError.name ? `${nameId}-e` : undefined}
            />
            {fieldError.name ? (
              <p id={`${nameId}-e`} role="alert" className="text-sm text-danger">
                {fieldError.name}
              </p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={phoneId}>{t.ba.sell.customer.phone}</Label>
            <Input
              id={phoneId}
              value={phoneText}
              onChange={(e) => setPhoneText(e.target.value)}
              placeholder={t.ba.sell.customer.phonePlaceholder}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={24}
              aria-invalid={fieldError.phone ? true : undefined}
              aria-describedby={fieldError.phone ? `${phoneId}-e` : undefined}
            />
            {fieldError.phone ? (
              <p id={`${phoneId}-e`} role="alert" className="text-sm text-danger">
                {fieldError.phone}
              </p>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{t.ba.sell.customer.hint}</p>
        </div>
        <div className="grid gap-3">
          <Button
            type="submit"
            size="lg"
            className="h-14 text-base"
            disabled={!nameText.trim() || !phoneText.trim()}
          >
            {t.ba.sell.customer.next}
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={skipCustomer}>
            {t.ba.sell.customer.skip}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t.ba.sell.customer.privacy}</p>
        </div>
      </form>
    );
  }

  return (
    <div className="grid gap-4 pb-32">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.ba.sell.title}</h1>
        <p className="text-sm text-muted-foreground">{shift.outletName}</p>
        <p className="flex items-center gap-2 text-sm">
          <span className="min-w-0 truncate font-medium">
            {'name' in customer
              ? fill(t.ba.sell.customer.for, { name: customer.name })
              : t.ba.sell.customer.skipped}
          </span>
          <button
            type="button"
            onClick={resetCustomer}
            className="min-h-12 shrink-0 px-2 text-sm font-medium text-primary-text"
          >
            {t.ba.sell.customer.change}
          </button>
        </p>
      </header>
      {cancelNote ? (
        <p role="status" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">
          {cancelNote}
        </p>
      ) : null}

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 z-10 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.ba.sell.search}
          aria-label={t.ba.sell.search}
          className="h-12 pl-10"
        />
      </div>

      <fieldset className="-mx-4 m-0 flex gap-2 overflow-x-auto border-0 px-4 pb-1">
        <legend className="sr-only">{t.ba.sell.rangeGroup}</legend>
        {[null, ...ranges].map((r) => (
          <button
            key={r ?? 'all'}
            type="button"
            aria-pressed={range === r}
            onClick={() => setRange(r)}
            className={cn(
              'min-h-12 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors duration-150',
              range === r ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
            )}
          >
            {r ?? t.common.all}
          </button>
        ))}
      </fieldset>

      {visible.length === 0 ? (
        <EmptyState scene="search" title={t.ba.sell.noMatch} body={t.ba.sell.noMatchHint} />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {visible.map((product) => {
            const qty = basket[product.id] ?? 0;
            return (
              <li key={product.id}>
                <div
                  className={cn(
                    'flex min-h-16 items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 transition-colors duration-150',
                    qty > 0 && 'border-primary bg-secondary',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setQty(product.id, qty + 1)}
                    className="min-h-12 min-w-0 flex-1 text-left"
                  >
                    <span className="block text-xs font-semibold tracking-wide text-primary-text">
                      {product.range}
                    </span>
                    <span className="block text-sm leading-snug font-medium">{product.name}</span>
                    {emptyAtOpening.has(product.id) ? (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <PackageOpen className="size-3.5" aria-hidden="true" />
                        {t.ba.sell.openingZero}
                      </span>
                    ) : null}
                  </button>
                  {qty > 0 ? (
                    <QtyStepper
                      value={qty}
                      max={maxQty}
                      onChange={(n) => setQty(product.id, n)}
                      label={fill(t.ba.count.qty, { name: product.name })}
                      increaseLabel={fill(t.ba.sell.increase, { name: product.name })}
                      decreaseLabel={fill(t.ba.sell.decrease, { name: product.name })}
                    />
                  ) : (
                    <button
                      type="button"
                      aria-label={fill(t.ba.sell.increase, { name: product.name })}
                      onClick={() => setQty(product.id, 1)}
                      className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground active:opacity-80"
                    >
                      <Plus className="size-5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <StickyAction>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {lines.length > 0 ? (
          <Button type="button" variant="outline" onClick={() => setViewing(true)}>
            <ShoppingBasket className="size-5" aria-hidden="true" />
            {fill(t.ba.sell.basketLines, { n: lines.length, units: formatNumber(units) })}
          </Button>
        ) : null}
        <Button
          size="lg"
          className="h-14 text-base"
          disabled={busy || lines.length === 0}
          onClick={save}
        >
          {busy ? t.ba.sell.saving : t.ba.sell.save}
        </Button>
      </StickyAction>

      <Sheet open={viewing} onOpenChange={setViewing}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t.ba.sell.basket}</SheetTitle>
            <SheetDescription>
              {fill(t.ba.sell.basketLines, { n: lines.length, units: formatNumber(units) })}
            </SheetDescription>
          </SheetHeader>
          <ul className="grid gap-2 px-4 pb-2">
            {lines.map((l) => (
              <li
                key={l.productId}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-2"
              >
                <span className="min-w-0 flex-1 text-sm font-medium">{l.product?.name}</span>
                <QtyStepper
                  value={l.qty}
                  max={maxQty}
                  onChange={(n) => setQty(l.productId, n)}
                  label={fill(t.ba.count.qty, { name: l.product?.name ?? '' })}
                  increaseLabel={fill(t.ba.sell.increase, { name: l.product?.name ?? '' })}
                  decreaseLabel={fill(t.ba.sell.decrease, { name: l.product?.name ?? '' })}
                />
                <button
                  type="button"
                  aria-label={fill(t.ba.sell.remove, { name: l.product?.name ?? '' })}
                  onClick={() => setQty(l.productId, 0)}
                  className="flex size-12 items-center justify-center rounded-lg text-danger"
                >
                  <Trash2 className="size-5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="grid gap-2 px-4 pb-4">
            <p className="text-center text-xs text-muted-foreground">
              {fill(t.ba.sell.maxQty, { n: maxQty })}
            </p>
            <Button variant="outline" onClick={() => setBasket({})}>
              <Minus className="size-4" aria-hidden="true" />
              {t.ba.sell.clear}
            </Button>
            <Button size="lg" disabled={busy} onClick={save}>
              {busy ? t.ba.sell.saving : t.ba.sell.save}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
