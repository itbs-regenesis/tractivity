'use client';

import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import type { BusinessDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { EventDto, EventListDto, EventOptionsDto } from '@/lib/api-schemas-events';
import { addMonths, MONTH_NAMES, monthGrid, parseDate, toYm } from '@/lib/calendar';
import { formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idEvents as e } from '@/lib/i18n/id-events';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { DayEventsDialog, EventDetailDialog } from './event-dialogs';
import { EventFormDialog } from './event-form-dialog';

/** Event names written in a day square before "+n lagi" stands for the rest. */
const NAMES_SHOWN = 2;

/** The popup that is open over the calendar, if any. */
type Popup =
  | { kind: 'day'; date: string }
  | { kind: 'detail'; id: string }
  | { kind: 'form'; event: EventDto | null; date: string };

const onDay = (event: EventDto, ymd: string) => event.startDate <= ymd && ymd <= event.endDate;

/** A finger cannot pick one name out of a day square; a mouse can. */
const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

/**
 * The event and promo calendar (D173), the same for the DA and the staff; what each may see and
 * change is decided on the server. The page is the month itself: a date opens a popup to add an
 * event, a name opens the popup of that event.
 */
export function EventCalendar({
  today,
  hint,
  className,
}: {
  today: BusinessDate;
  hint: string;
  className?: string;
}) {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const start = parseDate(today) ?? { year: 2026, month: 1, day: 1 };
  const [view, setView] = useState({ year: start.year, month: start.month });
  const [popup, setPopup] = useState<Popup | null>(null);
  // where focus goes back to when the last popup closes: what opened it, or else its day
  const opener = useRef<{ element: HTMLElement | null; date: string } | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  // like a wall calendar: only the weeks this month touches (four to six), so the rows are tall
  const weeks = monthGrid(view.year, view.month).filter((week) => week.some((c) => c.inMonth));
  const from = weeks[0]?.[0]?.ymd ?? today;
  const to = weeks.at(-1)?.at(-1)?.ymd ?? today;
  const list = useAsync(
    () => api<EventListDto>('GET', '/events', { query: { from, to } }),
    [from, to],
  );
  const options = useAsync(() => api<EventOptionsDto>('GET', '/events/options'), []);

  const events = list.status === 'ready' ? list.data.items : [];
  const monthTitle = `${MONTH_NAMES[view.month - 1]} ${view.year}`;
  const eventsOn = (ymd: string) => events.filter((ev) => onDay(ev, ymd));

  useEffect(() => {
    if (popup || !opener.current) return;
    const { element, date } = opener.current;
    opener.current = null;
    // after the dialog has let go of focus; a name that was removed leaves its day to return to
    window.setTimeout(() => {
      const target = element?.isConnected
        ? element
        : grid.current?.querySelector<HTMLElement>(`[data-day="${date}"]`);
      target?.focus();
    });
  }, [popup]);

  const open = (next: Popup, date: string) => {
    opener.current = { element: document.activeElement as HTMLElement | null, date };
    setPopup(next);
  };

  const openDay = (ymd: string) => {
    if (eventsOn(ymd).length > 0 && isTouch()) open({ kind: 'day', date: ymd }, ymd);
    else open({ kind: 'form', event: null, date: ymd }, ymd);
  };

  const addFromToolbar = () => {
    const inView = today.startsWith(toYm(view.year, view.month));
    const date = inView ? today : `${toYm(view.year, view.month)}-01`;
    open({ kind: 'form', event: null, date }, date);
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
      setPopup(null);
      list.reload();
    } catch (err) {
      toast({ tone: 'error', title: describeError(err) });
    }
  }

  const detail = popup?.kind === 'detail' ? events.find((ev) => ev.id === popup.id) : undefined;

  return (
    <div className={cn('flex min-h-[calc(100dvh-11.5rem)] flex-col gap-4', className)}>
      <PageHeader title={e.title} description={hint} />

      <section
        aria-label={fill(e.calendarLabel, { month: monthTitle })}
        className="flex flex-1 flex-col gap-2 rounded-[var(--radius-card)] bg-card p-2 clay-flat sm:p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-12"
            onClick={() => setView({ year: start.year, month: start.month })}
          >
            {e.today}
          </Button>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-12"
              aria-label={e.prevMonth}
              onClick={() => setView(addMonths(view, -1))}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-12"
              aria-label={e.nextMonth}
              onClick={() => setView(addMonths(view, 1))}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </Button>
          </div>
          <h2
            className="min-w-0 flex-1 text-lg font-semibold max-[359px]:order-first max-[359px]:basis-full sm:text-xl"
            aria-live="polite"
          >
            {monthTitle}
          </h2>
          <Button
            type="button"
            className="min-h-12 max-sm:w-full"
            disabled={options.status !== 'ready'}
            onClick={addFromToolbar}
          >
            <Plus className="size-4" aria-hidden="true" />
            {e.form.addTitle}
          </Button>
        </div>

        {list.status === 'error' || options.status === 'error' ? (
          <ErrorState
            title={e.loadFailed}
            onRetry={() => {
              list.reload();
              options.reload();
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col">
            <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground">
              {e.weekdays.map((day) => (
                <span key={day} aria-hidden="true" className="py-1">
                  {day}
                </span>
              ))}
            </div>
            <div
              ref={grid}
              aria-busy={list.status === 'loading'}
              // the weeks share whatever height the screen has left, and grow with their names
              className="grid flex-1 auto-rows-[minmax(5.5rem,auto)] grid-cols-7 border-t border-l border-border"
            >
              {weeks.flat().map((cell) => {
                const found = eventsOn(cell.ymd);
                return (
                  <div
                    key={cell.ymd}
                    className="relative flex min-w-0 flex-col gap-0.5 border-r border-b border-border p-0.5 hover:bg-accent/60 sm:p-1"
                  >
                    {/* the button covers its whole square (after:inset-0); names sit above it */}
                    <button
                      type="button"
                      data-day={cell.ymd}
                      aria-label={fill(e.dayLabel, {
                        date: formatBusinessDate(cell.ymd),
                        n: found.length,
                      })}
                      onClick={() => openDay(cell.ymd)}
                      className="flex h-7 w-full items-center justify-center after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-ring focus-visible:after:ring-inset"
                    >
                      <span
                        className={cn(
                          'num text-sm font-semibold',
                          // a muted colour, not transparency: the neighbouring days stay readable
                          !cell.inMonth && 'font-normal text-muted-foreground',
                          cell.ymd === today &&
                            'rounded-full bg-primary px-2 py-0.5 text-primary-foreground',
                        )}
                      >
                        {cell.day}
                      </span>
                    </button>
                    {found.slice(0, NAMES_SHOWN).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => open({ kind: 'detail', id: ev.id }, cell.ymd)}
                        title={ev.name}
                        className="relative z-10 block min-h-6 w-full min-w-0 truncate rounded bg-primary px-0.5 text-left text-[0.65rem] leading-6 font-semibold text-primary-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:px-1.5 sm:text-xs sm:leading-6 pointer-coarse:pointer-events-none"
                      >
                        {ev.name}
                      </button>
                    ))}
                    {found.length > NAMES_SHOWN ? (
                      <button
                        type="button"
                        onClick={() => open({ kind: 'day', date: cell.ymd }, cell.ymd)}
                        className="relative z-10 min-h-6 w-full rounded text-left text-[0.65rem] font-semibold text-primary-text focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:px-1.5 sm:text-xs pointer-coarse:pointer-events-none"
                      >
                        {fill(e.moreEvents, { n: found.length - NAMES_SHOWN })}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {popup?.kind === 'day' ? (
        <DayEventsDialog
          date={popup.date}
          events={eventsOn(popup.date)}
          onOpen={(ev) => setPopup({ kind: 'detail', id: ev.id })}
          onAdd={() => setPopup({ kind: 'form', event: null, date: popup.date })}
          onClose={() => setPopup(null)}
        />
      ) : null}
      {detail ? (
        <EventDetailDialog
          event={detail}
          onEdit={() => setPopup({ kind: 'form', event: detail, date: detail.startDate })}
          onRemove={() => void remove(detail)}
          onClose={() => setPopup(null)}
        />
      ) : null}
      {popup?.kind === 'form' && options.status === 'ready' ? (
        <EventFormDialog
          event={popup.event}
          day={popup.date}
          options={options.data}
          onClose={() => setPopup(null)}
          onSaved={() => {
            setPopup(null);
            list.reload();
          }}
        />
      ) : null}
    </div>
  );
}
