'use client';

import { CircleCheck, Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { useSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import type { CountLine } from '@/lib/api-schemas-work';
import { newClientUuid } from '@/lib/client-uuid';
import { formatBusinessDate, formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';
import { CountList, type Counts, countedCount, toCountLines } from './count-list';
import { StickyAction } from './sticky-action';
import { useToday } from './use-today';

type Suggestion = { counts: CountLine[]; source: 'LAST_CLOSING' | 'NONE'; fromDate: string | null };

/** Start of the work day: pick the outlet, then count the opening stock. */
export function OpenScreen() {
  const router = useRouter();
  const { enqueue } = useSync();
  const { status, today, reload } = useToday();
  const [step, setStep] = useState<'outlet' | 'count'>('outlet');
  const [outletId, setOutletId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Counts>({});
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // already started today: nothing to do here
  useEffect(() => {
    if (today?.shift) router.replace('/ba');
  }, [today?.shift, router]);

  // the outlet chosen last time is the default, unless somebody else works there today
  useEffect(() => {
    if (!today || outletId) return;
    const last = today.outlets.find((o) => o.id === today.lastOutletId && !o.takenByOther);
    if (last) setOutletId(last.id);
  }, [today, outletId]);

  const products = today?.catalogue ?? [];

  const apply = useCallback(
    (s: Suggestion | null) => {
      const map = new Map((s?.counts ?? []).map((c) => [c.productId, c.qty]));
      const next: Counts = {};
      for (const p of products)
        next[p.id] = s && s.source === 'LAST_CLOSING' ? (map.get(p.id) ?? 0) : null;
      setCounts(next);
    },
    [products],
  );

  async function goToCount() {
    if (!outletId) return;
    setError(null);
    let s: Suggestion | null = null;
    try {
      s = await api<Suggestion>('GET', '/shifts/opening-suggestion', { query: { outletId } });
      setNote(
        s.source === 'LAST_CLOSING' && s.fromDate
          ? fill(t.ba.open.sameApplied, { date: formatBusinessDate(s.fromDate, 'short') })
          : t.ba.open.noPrevious,
      );
    } catch {
      setNote(t.ba.open.suggestionFailed);
    }
    setSuggestion(s);
    apply(s);
    setStep('count');
  }

  const total = products.length;
  const done = countedCount(products, counts);
  const zeros = products.filter((p) => counts[p.id] === 0).length;
  const units = useMemo(
    () => Object.values(counts).reduce<number>((sum, q) => sum + (q ?? 0), 0),
    [counts],
  );
  const maxStock = today?.limits.maxStockQty ?? 999;

  async function save() {
    if (!today || !outletId || done < total || busy) return;
    setBusy(true);
    setError(null);
    const clientUuid = newClientUuid();
    const outcome = await enqueue({
      id: clientUuid,
      kind: 'open',
      payload: {
        clientUuid,
        outletId,
        clientTime: new Date().toISOString(),
        counts: toCountLines(products, counts),
      },
    });
    if (outcome.state === 'failed') {
      setError(outcome.message);
      setBusy(false);
      return;
    }
    router.replace('/ba');
  }

  if (status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error' || !today) return <ErrorState onRetry={reload} />;
  if (today.shift) return null;

  if (step === 'outlet') {
    return (
      <div className="grid gap-5 pb-24">
        <header className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.ba.open.title}</h1>
          <p className="text-sm text-muted-foreground">{t.ba.open.outletHint}</p>
        </header>
        {today.outlets.length === 0 ? (
          <EmptyState icon={Store} title={t.ba.open.noOutlets} body={t.ba.open.noOutletsHint} />
        ) : (
          <fieldset className="grid gap-2">
            <legend className="sr-only">{t.ba.open.chooseOutlet}</legend>
            {today.outlets.map((outlet) => {
              const selected = outletId === outlet.id;
              return (
                <label
                  key={outlet.id}
                  className={cn(
                    'flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl bg-card clay-flat px-4 py-3 transition-colors duration-150',
                    selected && 'border-primary bg-secondary',
                    outlet.takenByOther && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <input
                    type="radio"
                    name="outlet"
                    className="size-5 accent-[var(--primary)]"
                    checked={selected}
                    disabled={outlet.takenByOther}
                    onChange={() => setOutletId(outlet.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{outlet.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {outlet.takenByOther
                        ? t.ba.open.taken
                        : outlet.id === today.lastOutletId
                          ? `${outlet.city}, ${t.ba.open.lastUsed}`
                          : outlet.city}
                    </span>
                  </span>
                  {selected ? (
                    <CircleCheck className="size-5 text-primary" aria-hidden="true" />
                  ) : null}
                </label>
              );
            })}
          </fieldset>
        )}
        <StickyAction>
          <Button size="lg" disabled={!outletId} onClick={goToCount}>
            {t.ba.open.next}
          </Button>
        </StickyAction>
      </div>
    );
  }

  const outletName = today.outlets.find((o) => o.id === outletId)?.name ?? '';
  return (
    <div className="grid gap-4 pb-32">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.ba.open.title}</h1>
        <p className="text-sm font-medium">{outletName}</p>
        <p className="text-sm text-muted-foreground">{t.ba.open.countHint}</p>
      </header>
      {note ? (
        <p role="status" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">
          {note}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => apply(suggestion)}>
          {t.ba.open.sameAsYesterday}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setCounts((c) => Object.fromEntries(products.map((p) => [p.id, c[p.id] ?? 0])))
          }
        >
          {t.ba.count.fillRest}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setStep('outlet')}>
          {t.ba.open.changeOutlet}
        </Button>
      </div>
      <CountList
        products={products}
        counts={counts}
        max={maxStock}
        onChange={(productId, qty) => setCounts((c) => ({ ...c, [productId]: qty }))}
      />
      <StickyAction>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <p className="num text-center text-xs text-muted-foreground">
          {done < total
            ? fill(t.ba.count.progress, { done, total })
            : `${fill(t.ba.open.total, { skus: total, units: formatNumber(units) })}${
                zeros > 0 ? `, ${fill(t.ba.count.zeroSummary, { n: zeros })}` : ''
              }`}
        </p>
        <Button size="lg" disabled={busy || done < total} onClick={save}>
          {busy ? t.common.saving : t.ba.open.save}
        </Button>
      </StickyAction>
    </div>
  );
}
