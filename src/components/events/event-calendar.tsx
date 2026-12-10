'use client';

import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Section } from '@/components/layout/section';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { BusinessDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { EventDto, EventListDto, EventOptionsDto } from '@/lib/api-schemas-events';
import { addMonths, MONTH_NAMES, monthGrid, parseDate, toYm } from '@/lib/calendar';
import { formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { idEvents as e } from '@/lib/i18n/id-events';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { EventFormDialog } from './event-form-dialog';
import { StorePicker } from './store-picker';

/** Stores shown on a card before the rest are folded away. */
const STORES_SHOWN = 3;

const onDay = (event: EventDto, ymd: string) => event.startDate <= ymd && ymd <= event.endDate;

const rangeText = (event: EventDto) =>
  event.startDate === event.endDate
    ? formatBusinessDate(event.startDate, 'short')
    : fill(e.range, {
        from: formatBusinessDate(event.startDate, 'short'),
        to: formatBusinessDate(event.endDate, 'short'),
      });

function EventCard({
  event,
  onEdit,
  onRemove,
}: {
  event: EventDto;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const discounted = event.discounts.filter((d) => d.percent > 0);
  const names = event.outlets.map((o) => o.name);
  return (
    <li className="grid gap-2 rounded-2xl bg-muted/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="text-base font-semibold">{event.name}</h3>
          <p className="text-xs text-muted-foreground">
            {rangeText(event)} · {fill(e.by, { name: event.createdByName })}
          </p>
        </div>
        {event.canEdit ? (
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-12"
              onClick={onEdit}
              aria-label={`${e.edit}: ${event.name}`}
            >
              <Pencil className="size-4" aria-hidden="true" />
              {e.edit}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-12"
              onClick={onRemove}
              aria-label={`${e.remove}: ${event.name}`}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {e.remove}
            </Button>
          </div>
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {event.promoTypes.map((type) => (
          <li
            key={type}
            className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground"
          >
            {type === 'LAINNYA' && event.otherPromo ? event.otherPromo : e.types[type]}
          </li>
        ))}
      </ul>
      <p className="text-sm">
        {names.slice(0, STORES_SHOWN).join(', ')}
        {names.length > STORES_SHOWN ? (
          <details className="inline">
            <summary className="inline cursor-pointer text-primary-text">
              {' '}
              {fill(e.more, { n: names.length - STORES_SHOWN })}
            </summary>
            <span> {names.slice(STORES_SHOWN).join(', ')}</span>
          </details>
        ) : null}
      </p>
      {event.note ? <p className="text-sm whitespace-pre-line">{event.note}</p> : null}
      {event.promoTypes.includes('DISKON') ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-text">
            {discounted.length > 0
              ? fill(e.discountSummary, { n: discounted.length })
              : e.discountNone}
          </summary>
          <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {discounted.map((d) => (
              <li key={d.productId} className="flex justify-between gap-3">
                <span className="min-w-0">{d.productName}</span>
                <span className="num font-semibold">{d.percent}%</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

/**
 * The event and promo calendar (D173), the same for the DA and the staff; what each may see and
 * change is decided on the server. Pick a day, tick stores, add the event; the names stand under
 * their dates and in the list of the month.
 */
export function EventCalendar({ today, hint }: { today: BusinessDate; hint: string }) {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const start = parseDate(today) ?? { year: 2026, month: 1, day: 1 };
  const [view, setView] = useState({ year: start.year, month: start.month });
  const [selected, setSelected] = useState<string>(today);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ event: EventDto | null } | null>(null);

  const weeks = monthGrid(view.year, view.month);
  const from = weeks[0]?.[0]?.ymd ?? today;
  const to = weeks.at(-1)?.at(-1)?.ymd ?? today;
  const list = useAsync(
    () => api<EventListDto>('GET', '/events', { query: { from, to } }),
    [from, to],
  );
  const options = useAsync(() => api<EventOptionsDto>('GET', '/events/options'), []);

  const events = list.status === 'ready' ? list.data.items : [];
  const monthStart = `${toYm(view.year, view.month)}-01`;
  const monthEnd =
    weeks
      .flat()
      .filter((c) => c.inMonth)
      .at(-1)?.ymd ?? monthStart;
  const inMonth = events.filter((ev) => ev.startDate <= monthEnd && ev.endDate >= monthStart);
  const ofDay = events.filter((ev) => onDay(ev, selected));
  const monthTitle = `${MONTH_NAMES[view.month - 1]} ${view.year}`;

  const move = (delta: number) => {
    const next = addMonths(view, delta);
    setView(next);
    setSelected(`${toYm(next.year, next.month)}-01`);
  };

  async function remove(event: EventDto) {
    const ok = await confirm({
      title: e.removeTitle,
      body: fill(e.removeBody, { name: event.name }),
      confirmLabel: e.removeConfirm,
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api('DELETE', `/events/${event.id}`);
      toast({ tone: 'success', title: e.removed });
      list.reload();
    } catch (err) {
      toast({ tone: 'error', title: describeError(err) });
    }
  }

  return (
    <div className="grid gap-5">
      <PageHeader title={e.title} description={hint} />

      <section
        aria-label={fill(e.calendarLabel, { month: monthTitle })}
        className="grid gap-2 rounded-[var(--radius-card)] bg-card p-2 clay-flat sm:p-4"
      >
        {/* wraps on a 320px phone: "Hari ini" then takes its own line */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-12"
            aria-label={e.prevMonth}
            onClick={() => move(-1)}
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
          <h2
            className="min-w-0 flex-1 text-center text-base font-semibold sm:text-lg"
            aria-live="polite"
          >
            {monthTitle}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-12"
            aria-label={e.nextMonth}
            onClick={() => move(1)}
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 max-[359px]:w-full"
            onClick={() => {
              setView({ year: start.year, month: start.month });
              setSelected(today);
            }}
          >
            {e.today}
          </Button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground">
          {e.weekdays.map((day) => (
            <span key={day} aria-hidden="true">
              {day}
            </span>
          ))}
        </div>
        {list.status === 'error' ? (
          <ErrorState title={e.loadFailed} onRetry={list.reload} />
        ) : (
          <div className="grid grid-cols-7 gap-px">
            {weeks.flat().map((cell) => {
              const found = events.filter((ev) => onDay(ev, cell.ymd));
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  aria-pressed={cell.ymd === selected}
                  aria-label={fill(e.dayLabel, {
                    date: formatBusinessDate(cell.ymd),
                    n: found.length,
                  })}
                  onClick={() => setSelected(cell.ymd)}
                  className={cn(
                    'flex min-h-16 min-w-0 flex-col items-stretch gap-0.5 rounded-lg border p-0.5 text-left sm:min-h-24 sm:p-1',
                    cell.ymd === selected
                      ? 'border-primary bg-primary/10'
                      : 'border-transparent hover:bg-accent',
                  )}
                >
                  <span
                    className={cn(
                      'num self-center text-sm font-semibold sm:self-start',
                      // a muted colour, not transparency: the neighbouring days stay readable
                      !cell.inMonth && 'font-normal text-muted-foreground',
                      cell.ymd === today &&
                        'rounded-full bg-primary px-1.5 text-primary-foreground',
                    )}
                  >
                    {cell.day}
                  </span>
                  {found.slice(0, 2).map((ev) => (
                    <span
                      key={ev.id}
                      className="block truncate rounded bg-secondary px-0.5 text-[0.65rem] leading-4 text-secondary-foreground sm:text-xs"
                    >
                      {ev.name}
                    </span>
                  ))}
                  {found.length > 2 ? (
                    <span className="text-[0.65rem] text-muted-foreground">
                      {fill(e.more, { n: found.length - 2 })}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <Section id="event-day" title={fill(e.dayTitle, { date: formatBusinessDate(selected) })}>
        {list.status === 'loading' ? (
          <Skeleton className="h-20 w-full rounded-2xl" aria-label={t.common.loading} />
        ) : ofDay.length === 0 ? (
          <p className="text-sm text-muted-foreground">{e.noEventDay}</p>
        ) : (
          <ul className="grid gap-3">
            {ofDay.map((ev) => (
              <EventCard
                key={ev.id}
                event={ev}
                onEdit={() => setEditing({ event: ev })}
                onRemove={() => void remove(ev)}
              />
            ))}
          </ul>
        )}
      </Section>

      <Section id="event-new" title={e.pickStores}>
        {options.status === 'ready' ? (
          <>
            <StorePicker stores={options.data.outlets} picked={picked} onChange={setPicked} />
            <Button
              type="button"
              className="min-h-12 w-full sm:w-fit"
              disabled={picked.size === 0}
              onClick={() => setEditing({ event: null })}
            >
              {picked.size === 0 ? e.add : fill(e.addCount, { n: picked.size })}
            </Button>
          </>
        ) : options.status === 'error' ? (
          <ErrorState title={e.loadFailed} onRetry={options.reload} />
        ) : (
          <Skeleton className="h-40 w-full rounded-2xl" aria-label={t.common.loading} />
        )}
      </Section>

      <Section id="event-month" title={e.monthList}>
        {inMonth.length === 0 ? (
          <div className="grid gap-1 text-sm text-muted-foreground">
            <p>{e.monthEmpty}</p>
            <p>{e.monthEmptyHint}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {inMonth.map((ev) => (
              <li key={ev.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-3 py-2 text-left"
                  onClick={() => setSelected(ev.startDate < monthStart ? monthStart : ev.startDate)}
                >
                  <span className="font-medium">{ev.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {rangeText(ev)} · {fill(e.stores, { n: ev.outlets.length })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {editing && options.status === 'ready' ? (
        <EventFormDialog
          event={editing.event}
          day={selected}
          initialStores={picked}
          options={options.data}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setPicked(new Set());
            list.reload();
          }}
        />
      ) : null}
    </div>
  );
}
