'use client';

import { CircleCheck, Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { useSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { WORK_SHIFT_KEYS, type WorkShiftKey } from '@/domain/enums';
import { WORK_SHIFTS } from '@/domain/work-shift';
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
/** City and region: a DA may work in several regions (D167). A day saved before that has no region. */
const placeOf = (outlet: { city: string; regionName?: string }) =>
  outlet.regionName && outlet.regionName.toLowerCase() !== outlet.city.toLowerCase()
    ? `${outlet.city} · ${outlet.regionName}`
    : outlet.city;

export function OpenScreen() {
  const router = useRouter();
  const { enqueue } = useSync();
  const { status, today, reload } = useToday();
  const [step, setStep] = useState<'outlet' | 'count'>('outlet');
  const [outletId, setOutletId] = useState<string | null>(null);
  const [workShift, setWorkShift] = useState<WorkShiftKey | null>(null);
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
    if (!today || !outletId || !workShift || done < total || busy) return;
    setBusy(true);
    setError(null);
    const clientUuid = newClientUuid();
    const outcome = await enqueue({
      id: clientUuid,
      kind: 'open',
      payload: {
        clientUuid,
        outletId,
        workShift,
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
        <PageHeader title={t.ba.open.title} description={t.ba.open.outletHint} />
        {today.dayOff ? (
          <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-sm">
            {t.ba.today.dayOffOptional}
          </p>
        ) : null}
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
                    className="accent-[var(--primary)]"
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
                          ? `${placeOf(outlet)}, ${t.ba.open.lastUsed}`
                          : placeOf(outlet)}
                    </span>
                  </span>
                  {selected ? (
                    <CircleCheck className="size-5 text-primary-text" aria-hidden="true" />
                  ) : null}
                </label>
              );
            })}
          </fieldset>
        )}
        {today.outlets.length > 0 ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-base font-bold">{t.ba.open.chooseShift}</legend>
            <p className="text-sm text-muted-foreground">{t.ba.open.shiftHint}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {WORK_SHIFT_KEYS.map((key) => {
                const shift = WORK_SHIFTS[key];
                const selected = workShift === key;
                return (
                  <label
                    key={key}
                    className={cn(
                      'flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl bg-card clay-flat px-4 py-3 transition-[background-color,transform] duration-150 active:scale-[0.98]',
                      selected && 'bg-secondary',
                    )}
                  >
                    <input
                      type="radio"
                      name="work-shift"
                      className="accent-[var(--primary)]"
                      checked={selected}
                      onChange={() => setWorkShift(key)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{shift.label}</span>
                      <span className="num block text-xs text-muted-foreground">
                        {shift.start} - {shift.end}
                      </span>
                    </span>
                    {selected ? (
                      <CircleCheck className="size-5 text-primary-text" aria-hidden="true" />
                    ) : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
        <StickyAction>
          <Button size="lg" disabled={!outletId || !workShift} onClick={goToCount}>
            {t.ba.open.next}
          </Button>
        </StickyAction>
      </div>
    );
  }

  const outletName = today.outlets.find((o) => o.id === outletId)?.name ?? '';
  return (
    <div className="grid gap-4 pb-32">
      <PageHeader
        title={t.ba.open.title}
        description={
          <>
            <span className="block font-bold text-foreground">
              {outletName}
              {workShift ? ` · ${WORK_SHIFTS[workShift].label}` : ''}
            </span>
            {t.ba.open.countHint}
          </>
        }
      />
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
      <p role="status" className="num text-xs text-muted-foreground">
        {done < total
          ? fill(t.ba.count.progress, { done, total })
          : `${fill(t.ba.open.total, { skus: total, units: formatNumber(units) })}${
              zeros > 0 ? `, ${fill(t.ba.count.zeroSummary, { n: zeros })}` : ''
            }`}
      </p>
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
        <Button size="lg" disabled={busy || done < total} onClick={save}>
          {busy ? t.common.saving : t.ba.open.save}
        </Button>
      </StickyAction>
    </div>
  );
}
