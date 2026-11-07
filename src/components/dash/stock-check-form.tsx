'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { QtyStepper } from '@/components/ba/qty-stepper';
import { useToast } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto } from '@/lib/api-schemas';
import type { LastCountsDto, StockVisitDto } from '@/lib/api-schemas-field';
import { newClientUuid } from '@/lib/client-uuid';
import { formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';

type Counts = Record<string, number | null>;

/**
 * The supervisor counts what is on the shelf of one shop. Only the products counted are saved; a
 * product left empty is not recorded. The count of the last visit is shown beside each product
 * so a big drop stands out. Saving needs a signal: the form stays filled when it fails.
 */
export function StockCheckForm({ maxQty, lowLevel }: { maxQty: number; lowLevel: number }) {
  const router = useRouter();
  const { toast } = useToast();
  const outletId = useId();
  const noteId = useId();
  const [outlet, setOutlet] = useState('');
  const [counts, setCounts] = useState<Counts>({});
  const [restock, setRestock] = useState(false);
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // one id per attempt: pressing save twice, or a retry after a lost answer, never counts twice
  const [clientUuid] = useState(() => newClientUuid());

  const outlets = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );
  const products = useAsync(
    () => api<{ items: ProductDto[] }>('GET', '/products', { query: { limit: 100 } }),
    [],
  );
  const last = useAsync(
    () =>
      outlet
        ? api<LastCountsDto>('GET', '/stock-visits/last', { query: { outletId: outlet } })
        : Promise.resolve<LastCountsDto | null>(null),
    [outlet],
  );
  const lastByProduct = useMemo(
    () =>
      new Map(
        (last.status === 'ready' && last.data ? last.data.counts : []).map((c) => [
          c.productId,
          c.qty,
        ]),
      ),
    [last],
  );

  // a different shop starts from an empty form
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the shop decides
  useEffect(() => {
    setCounts({});
    setRestock(false);
    setNote('');
    setError(null);
  }, [outlet]);

  if (outlets.status === 'error' || products.status === 'error') {
    return (
      <ErrorState
        title={t.dash.stock.form.loadFailed}
        onRetry={() => {
          outlets.reload();
          products.reload();
        }}
      />
    );
  }
  if (outlets.status === 'loading' || products.status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }

  const shops = outlets.data.items.filter((o) => o.isActive);
  const active = products.data.items.filter((p) => p.isActive);
  const q = query.trim().toLowerCase();
  const visible = active.filter((p) => q === '' || p.name.toLowerCase().includes(q));
  const counted = Object.entries(counts).filter(([, v]) => v !== null) as Array<[string, number]>;

  async function save() {
    if (busy) return;
    if (!outlet) return setError(t.dash.stock.form.needOutlet);
    if (counted.length === 0) return setError(t.dash.stock.form.needItems);
    setBusy(true);
    setError(null);
    try {
      const visit = await api<StockVisitDto>('POST', '/stock-visits', {
        body: {
          clientUuid,
          clientTime: new Date().toISOString(),
          outletId: outlet,
          restockAdvised: restock,
          ...(note.trim() ? { note: note.trim() } : {}),
          items: counted.map(([productId, qty]) => ({ productId, qty })),
        },
      });
      toast({
        title:
          `${t.dash.stock.form.saved} ${visit.lowCount > 0 ? fill(t.dash.stock.form.counted, { n: visit.itemCount, low: visit.lowCount }) : ''}`.trim(),
        tone: 'success',
      });
      router.push('/dasbor/stok-toko');
      router.refresh();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 0 ? t.dash.stock.form.offline : describeError(e),
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 pb-4">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.stock.form.title}</h1>
        <p className="text-sm text-muted-foreground">{t.dash.stock.hintSpv}</p>
      </header>

      <div className="grid gap-1.5">
        <Label htmlFor={outletId}>{t.dash.stock.form.outlet}</Label>
        <NativeSelect id={outletId} value={outlet} onChange={(e) => setOutlet(e.target.value)}>
          <option value="">{t.dash.stock.form.outletPlaceholder}</option>
          {shops.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
      </div>

      {outlet ? (
        <>
          <section className="grid gap-3" aria-label={t.dash.stock.form.productsTitle}>
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">{t.dash.stock.form.productsTitle}</h2>
              <p className="text-xs text-muted-foreground">{t.dash.stock.form.productsHint}</p>
            </div>
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.dash.stock.form.search}
              aria-label={t.dash.stock.form.search}
            />
            {visible.length === 0 ? (
              <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                {t.dash.stock.form.noMatch}
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {visible.map((p) => {
                  const before = lastByProduct.get(p.id);
                  return (
                    <li
                      key={p.id}
                      className="flex min-h-16 flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-3 py-2 clay-flat"
                    >
                      <span className="min-w-0 flex-1 basis-40">
                        <span className="block text-xs text-muted-foreground">{p.range}</span>
                        <span className="block text-sm leading-snug font-medium">{p.name}</span>
                        <span className="num block text-xs text-muted-foreground">
                          {before === undefined
                            ? t.dash.stock.form.lastNone
                            : fill(t.dash.stock.form.last, { n: formatNumber(before) })}
                        </span>
                      </span>
                      <QtyStepper
                        value={counts[p.id] ?? null}
                        max={maxQty}
                        onChange={(n) => setCounts((c) => ({ ...c, [p.id]: n }))}
                        label={fill(t.ba.count.qty, { name: p.name })}
                        increaseLabel={fill(t.ba.sell.increase, { name: p.name })}
                        decreaseLabel={fill(t.ba.sell.decrease, { name: p.name })}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="grid gap-4 rounded-2xl bg-card p-4 clay-flat">
            <label className="flex min-h-12 items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={restock}
                onChange={(e) => setRestock(e.target.checked)}
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{t.dash.stock.form.restock}</span>
                <span className="text-xs text-muted-foreground">
                  {t.dash.stock.form.restockHint}
                </span>
              </span>
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor={noteId}>{t.dash.stock.form.note}</Label>
              <Textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 300))}
                placeholder={t.dash.stock.form.notePlaceholder}
                rows={2}
              />
            </div>
          </section>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-3 z-20 grid gap-2 rounded-[var(--radius-card)] bg-card p-3 [box-shadow:var(--bar-shadow-up)] max-lg:bottom-24">
        <p className="num text-center text-xs text-muted-foreground">
          {counted.length === 0
            ? t.dash.stock.form.needItems
            : fill(t.dash.stock.form.counted, {
                n: counted.length,
                low: counted.filter(([, v]) => v <= lowLevel).length,
              })}
        </p>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
          <Button
            size="lg"
            onClick={save}
            disabled={busy || !outlet || counted.length === 0}
            className="min-w-0 whitespace-normal sm:order-2"
          >
            <Check className="size-5" aria-hidden="true" />
            {busy ? t.dash.stock.form.saving : t.dash.stock.form.save}
          </Button>
          <Button asChild variant="outline" size="lg" className="sm:order-1">
            <Link href="/dasbor/stok-toko">{t.dash.stock.form.back}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
