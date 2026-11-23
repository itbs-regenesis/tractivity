'use client';

import { Sunrise } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { useSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  COMPETITOR_ACTIVITY_TYPES,
  COMPETITOR_BRANDS,
  COMPETITOR_TYPE_LABEL,
} from '@/domain/competitor';
import { trafficProblem } from '@/domain/field';
import { api } from '@/lib/api-client';
import type { TrafficTodayDto } from '@/lib/api-schemas-field';
import { newClientUuid } from '@/lib/client-uuid';
import { formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { QtyStepper } from './qty-stepper';
import { StickyAction } from './sticky-action';

type Draft = {
  visitors: number;
  approached: number;
  browsing: number;
  storeTx: string;
  note: string;
  stockOutNote: string;
  competitorActivity: string;
  competitorTags: string[];
};

const EMPTY: Draft = {
  visitors: 0,
  approached: 0,
  browsing: 0,
  storeTx: '',
  note: '',
  stockOutNote: '',
  competitorActivity: '',
  competitorTags: [],
};

function draftOf(data: TrafficTodayDto): Draft {
  const c = data.current;
  return c
    ? {
        visitors: c.visitors,
        approached: c.approached,
        browsing: c.browsing ?? 0,
        storeTx: c.storeUriageTransactions === null ? '' : String(c.storeUriageTransactions),
        note: c.note ?? '',
        stockOutNote: c.stockOutNote ?? '',
        competitorActivity: c.competitorActivity ?? '',
        competitorTags: c.competitorTags ?? [],
      }
    : EMPTY;
}

/** One counter row: the label, a hint, and the stepper with a number box for typing. */
function CounterRow({
  label,
  hint,
  value,
  onChange,
  error,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (n: number) => void;
  error?: string | null;
}) {
  return (
    <div className="grid gap-2 rounded-2xl bg-card p-4 clay-flat">
      <div className="grid gap-0.5">
        <p className="text-sm font-semibold">{label}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <QtyStepper
        value={value}
        max={100000}
        onChange={onChange}
        label={label}
        increaseLabel={`+1 ${label}`}
        decreaseLabel={`-1 ${label}`}
        className="justify-between"
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Data Traffic of the DA's day: how many people came into the shop, how many were approached, how
 * many looked around the Uriage counter. The figures are running totals the DA updates through the
 * day; each save is a new revision on the server. The Uriage purchases next to them come from the
 * DA's own sales log and cannot be typed.
 */
export function TrafficScreen() {
  const { enqueue, sentCount } = useSync();
  const { toast } = useToast();
  const { status, data, reload } = useAsync(
    () => api<TrafficTodayDto>('GET', '/traffic/today'),
    [sentCount],
  );
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storeId = useId();
  const noteId = useId();
  const stockOutId = useId();
  const competitorId = useId();

  // Fill the form from the server once, and again after a save; never over what the DA is typing.
  useEffect(() => {
    if (data && !touched) setDraft(draftOf(data));
  }, [data, touched]);

  if (status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error') return <ErrorState title={t.ba.traffic.loadFailed} onRetry={reload} />;
  if (!data.shift) {
    return (
      <EmptyState
        icon={Sunrise}
        title={t.ba.traffic.needOpenTitle}
        body={t.ba.traffic.needOpenBody}
        action={
          <Button asChild size="lg">
            <Link href="/ba/mulai">{t.ba.traffic.needOpenAction}</Link>
          </Button>
        }
      />
    );
  }

  const problem = trafficProblem(draft);
  const storeTxNumber = draft.storeTx.trim() === '' ? null : Number(draft.storeTx);
  const storeTxBad =
    storeTxNumber !== null && (!Number.isInteger(storeTxNumber) || storeTxNumber < 0);
  const set = (patch: Partial<Draft>) => {
    setTouched(true);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const unchanged = !touched && data.current !== null;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || problem || storeTxBad) return;
    setBusy(true);
    setError(null);
    const clientUuid = newClientUuid();
    const outcome = await enqueue({
      id: clientUuid,
      kind: 'traffic',
      payload: {
        clientUuid,
        clientTime: new Date().toISOString(),
        visitors: draft.visitors,
        approached: draft.approached,
        browsing: draft.browsing,
        storeUriageTransactions: storeTxNumber,
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
        ...(draft.stockOutNote.trim() ? { stockOutNote: draft.stockOutNote.trim() } : {}),
        ...(draft.competitorTags.length > 0 ? { competitorTags: draft.competitorTags } : {}),
        ...(draft.competitorActivity.trim()
          ? { competitorActivity: draft.competitorActivity.trim() }
          : {}),
      },
    });
    setBusy(false);
    if (outcome.state === 'failed') {
      setError(outcome.message);
      return;
    }
    toast({
      title: outcome.state === 'queued' ? t.ba.traffic.savedQueued : t.ba.traffic.saved,
      tone: 'success',
    });
    setTouched(false);
    reload();
  }

  const trail = data.trail;
  return (
    <form onSubmit={save} className="grid gap-4 pb-36" noValidate>
      <PageHeader
        title={t.ba.traffic.title}
        description={
          <>
            {data.shift.outletName} · {t.ba.traffic.hint}
          </>
        }
        note={
          trail ? (
            <span className="num text-xs">
              {fill(trail.late ? t.ba.traffic.lastLate : t.ba.traffic.lastSaved, {
                time: formatTime(new Date(trail.recordedAt)),
              })}
              {' · '}
              {fill(t.ba.traffic.capturedAt, { time: formatTime(new Date(trail.capturedAt)) })}
            </span>
          ) : null
        }
      />

      <div className="grid gap-3 rise-list">
        <div className="grid gap-3 rounded-2xl bg-secondary p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-secondary-foreground">{t.ba.traffic.sales}</p>
            <p className="num text-3xl font-bold text-secondary-foreground">
              {formatNumber(data.uriageTransactions)}
            </p>
          </div>
          <p className="num text-xs text-secondary-foreground">
            {fill(t.ba.traffic.salesUnits, { n: formatNumber(data.uriageUnits) })}
          </p>
        </div>

        <CounterRow
          label={t.ba.traffic.visitors}
          hint={t.ba.traffic.visitorsHint}
          value={draft.visitors}
          onChange={(n) => set({ visitors: n })}
        />
        <CounterRow
          label={t.ba.traffic.approached}
          value={draft.approached}
          onChange={(n) => set({ approached: n })}
          error={problem === 'approached_over_visitors' ? t.ba.traffic.overVisitors : null}
        />
        <CounterRow
          label={t.ba.traffic.browsing}
          hint={t.ba.traffic.browsingHint}
          value={draft.browsing}
          onChange={(n) => set({ browsing: n })}
          error={problem === 'browsing_over_visitors' ? t.ba.traffic.overVisitors : null}
        />

        <div className="grid gap-1.5 rounded-2xl bg-card p-4 clay-flat">
          <Label htmlFor={storeId}>{t.ba.traffic.storeTx}</Label>
          <Input
            id={storeId}
            value={draft.storeTx}
            onChange={(e) => set({ storeTx: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            inputMode="numeric"
            autoComplete="off"
            placeholder="-"
            className="num"
          />
          <p className="text-xs text-muted-foreground">{t.ba.traffic.storeTxHint}</p>
        </div>

        <div className="grid gap-1.5 rounded-2xl bg-card p-4 clay-flat">
          <Label htmlFor={noteId}>{t.ba.traffic.note}</Label>
          <Textarea
            id={noteId}
            value={draft.note}
            onChange={(e) => set({ note: e.target.value.slice(0, 300) })}
            placeholder={t.ba.traffic.notePlaceholder}
            rows={2}
          />
        </div>

        <div className="grid gap-1.5 rounded-2xl bg-card p-4 clay-flat">
          <Label htmlFor={stockOutId}>{t.ba.traffic.stockOut}</Label>
          <Textarea
            id={stockOutId}
            value={draft.stockOutNote}
            onChange={(e) => set({ stockOutNote: e.target.value.slice(0, 500) })}
            placeholder={t.ba.traffic.stockOutPlaceholder}
            rows={2}
          />
        </div>

        <fieldset className="grid gap-3 rounded-2xl bg-card p-4 clay-flat">
          <legend className="sr-only">{t.ba.traffic.competitorTags}</legend>
          <div className="grid gap-0.5">
            <p className="text-sm font-semibold">{t.ba.traffic.competitorTags}</p>
            <p className="text-xs text-muted-foreground">{t.ba.traffic.competitorTagsHint}</p>
          </div>
          {COMPETITOR_BRANDS.map((brand) => (
            <div key={brand} className="grid gap-1.5">
              <p className="text-xs font-bold">{brand}</p>
              <div className="flex flex-wrap gap-2">
                {COMPETITOR_ACTIVITY_TYPES.map((type) => {
                  const tag = `${brand}:${type}`;
                  const on = draft.competitorTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          competitorTags: on
                            ? draft.competitorTags.filter((x) => x !== tag)
                            : [...draft.competitorTags, tag],
                        })
                      }
                      className={cn(
                        'min-h-12 rounded-full border px-4 text-sm font-bold transition-[background-color,transform] duration-150 active:scale-[0.96]',
                        on
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input bg-card text-foreground',
                      )}
                    >
                      {COMPETITOR_TYPE_LABEL[type]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </fieldset>

        <div className="grid gap-1.5 rounded-2xl bg-card p-4 clay-flat">
          <Label htmlFor={competitorId}>{t.ba.traffic.competitor}</Label>
          <Textarea
            id={competitorId}
            value={draft.competitorActivity}
            onChange={(e) => set({ competitorActivity: e.target.value.slice(0, 500) })}
            placeholder={t.ba.traffic.competitorPlaceholder}
            rows={3}
          />
        </div>
      </div>

      <StickyAction>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          className="h-14 text-base"
          disabled={busy || unchanged || problem !== null || storeTxBad}
        >
          {busy ? t.ba.traffic.saving : unchanged ? t.ba.traffic.unchanged : t.ba.traffic.save}
        </Button>
      </StickyAction>
    </form>
  );
}
