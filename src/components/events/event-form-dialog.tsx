'use client';

import { useId, useState } from 'react';
import { FormDialog } from '@/components/dash/form-dialog';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { checkEvent, PROMO_TYPES, type PromoType } from '@/domain/events';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { EventBody, EventDto, EventOptionsDto } from '@/lib/api-schemas-events';
import { fill } from '@/lib/i18n/fill';
import { idEvents as e } from '@/lib/i18n/id-events';
import { StorePicker } from './store-picker';

const percentOk = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;
};
const percentOf = (text: string) => Math.round(Number(text.replace(',', '.')) * 100) / 100;

/** Adds or changes one event: name, dates, stores, note, promo types, and the discount per product. */
export function EventFormDialog({
  event,
  day,
  options,
  onClose,
  onSaved,
}: {
  event: EventDto | null;
  day: string;
  options: EventOptionsDto;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const startId = useId();
  const endId = useId();
  const [name, setName] = useState(event?.name ?? '');
  const [start, setStart] = useState(event?.startDate ?? day);
  const [end, setEnd] = useState(event?.endDate ?? day);
  const [stores, setStores] = useState<Set<string>>(
    // someone with one work store has nothing to choose
    () => {
      if (event) return new Set(event.outlets.map((o) => o.id));
      return new Set(options.outlets.length === 1 ? options.outlets.map((o) => o.id) : []);
    },
  );
  const [note, setNote] = useState(event?.note ?? '');
  const [types, setTypes] = useState<Set<PromoType>>(() => new Set(event?.promoTypes ?? []));
  const [other, setOther] = useState(event?.otherPromo ?? '');
  const [bulk, setBulk] = useState('');
  const [percent, setPercent] = useState<Record<string, string>>(() =>
    Object.fromEntries((event?.discounts ?? []).map((d) => [d.productId, String(d.percent)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // the list is open while there is still a store to choose
  const [storesOpen, setStoresOpen] = useState(() => stores.size === 0);

  const discounted = types.has('DISKON');
  const missing = options.products.filter((p) => !percentOk(percent[p.id] ?? '')).length;

  const fillPercent = (onlyEmpty: boolean) => {
    if (!percentOk(bulk)) return;
    setPercent((prev) => {
      const next = { ...prev };
      for (const p of options.products) {
        if (!onlyEmpty || (next[p.id] ?? '').trim() === '') next[p.id] = bulk;
      }
      return next;
    });
  };

  async function save() {
    if (name.trim().length < 2) return setError(e.form.needName);
    if (stores.size === 0) return setError(e.form.needStores);
    if (types.size === 0) return setError(e.form.needType);
    if (types.has('LAINNYA') && !other.trim()) return setError(e.form.needOther);
    if (discounted && missing > 0) return setError(e.form.needDiscounts);
    const body: EventBody = {
      name: name.trim(),
      startDate: start,
      endDate: end,
      outletIds: [...stores],
      note: note.trim() || null,
      promoTypes: PROMO_TYPES.filter((t) => types.has(t)),
      otherPromo: types.has('LAINNYA') ? other.trim() : null,
      discounts: discounted
        ? options.products.map((p) => ({
            productId: p.id,
            percent: percentOf(percent[p.id] ?? ''),
          }))
        : [],
    };
    // the same rules as the server, so a mistake is shown before the request goes out
    const found = checkEvent({ ...body, otherPromo: body.otherPromo ?? null }, []);
    if (found) return setError(e.form.badDates);
    setBusy(true);
    setError(null);
    try {
      if (event) await api('PUT', `/events/${event.id}`, { body });
      else await api('POST', '/events', { body });
      toast({ tone: 'success', title: e.form.saved });
      onSaved();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title={event ? e.form.editTitle : e.form.addTitle}
      description={e.form.hint}
      busy={busy}
      error={error}
      submitLabel={e.form.save}
      onClose={onClose}
      onSubmit={() => void save()}
      wide
    >
      <label className="grid gap-1 text-sm font-medium">
        {e.form.name}
        <Input
          value={name}
          onChange={(ev) => setName(ev.target.value)}
          placeholder={e.form.namePlaceholder}
          maxLength={100}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={startId} className="grid gap-1 text-sm font-medium">
          {e.form.start}
          <DateField
            id={startId}
            value={start}
            onValueChange={(v) => {
              if (!v) return;
              setStart(v);
              if (end < v) setEnd(v);
            }}
          />
        </label>
        <label htmlFor={endId} className="grid gap-1 text-sm font-medium">
          {e.form.end}
          <DateField id={endId} value={end} min={start} onValueChange={(v) => v && setEnd(v)} />
        </label>
      </div>

      <details
        className="rounded-2xl border border-border px-3 py-1"
        open={storesOpen}
        onToggle={(ev) => setStoresOpen(ev.currentTarget.open)}
      >
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
          {fill(e.form.stores, { n: stores.size })}
          <span className="ml-auto text-primary-text">{e.form.changeStores}</span>
        </summary>
        <div className="py-2">
          <StorePicker stores={options.outlets} picked={stores} onChange={setStores} />
        </div>
      </details>

      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium">{e.form.types}</legend>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {PROMO_TYPES.map((type) => (
            <label
              key={type}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm hover:bg-accent"
            >
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[var(--primary)]"
                checked={types.has(type)}
                onChange={(ev) => {
                  const next = new Set(types);
                  if (ev.target.checked) next.add(type);
                  else next.delete(type);
                  setTypes(next);
                }}
              />
              {e.types[type]}
            </label>
          ))}
        </div>
      </fieldset>

      {types.has('LAINNYA') ? (
        <label className="grid gap-1 text-sm font-medium">
          {e.form.other}
          <Input
            value={other}
            onChange={(ev) => setOther(ev.target.value)}
            placeholder={e.form.otherPlaceholder}
            maxLength={80}
          />
        </label>
      ) : null}

      {discounted ? (
        <fieldset className="grid gap-2 rounded-2xl border border-border p-3">
          <legend className="px-1 text-sm font-medium">{e.form.discounts}</legend>
          <p className="text-xs text-muted-foreground">{e.form.discountsHint}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid w-28 gap-1 text-xs font-medium text-muted-foreground">
              {e.form.bulk}
              <Input
                inputMode="decimal"
                value={bulk}
                onChange={(ev) => setBulk(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key !== 'Enter') return;
                  ev.preventDefault();
                  fillPercent(false);
                }}
              />
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-12"
              onClick={() => fillPercent(false)}
            >
              {e.form.fillAll}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-12"
              onClick={() => fillPercent(true)}
            >
              {e.form.fillEmpty}
            </Button>
            <p role="status" className="ml-auto text-xs text-muted-foreground">
              {missing > 0 ? fill(e.form.missing, { n: missing }) : ''}
            </p>
          </div>
          <ul className="grid max-h-[40dvh] gap-1 overflow-y-auto sm:grid-cols-2">
            {options.products.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 text-sm hover:bg-accent">
                  <span className="min-w-0">{p.name}</span>
                  <Input
                    inputMode="decimal"
                    className="w-20 shrink-0 text-right tabular-nums"
                    aria-label={fill(e.form.percentOf, { name: p.name })}
                    value={percent[p.id] ?? ''}
                    onChange={(ev) => setPercent({ ...percent, [p.id]: ev.target.value })}
                  />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}

      <label className="grid gap-1 text-sm font-medium">
        {e.form.note}
        <Textarea
          value={note}
          onChange={(ev) => setNote(ev.target.value)}
          placeholder={e.form.notePlaceholder}
          maxLength={1000}
        />
      </label>
    </FormDialog>
  );
}
