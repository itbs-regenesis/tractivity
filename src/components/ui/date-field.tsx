'use client';

import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { businessDateOf } from '@/domain/dates';
import {
  addDaysTo,
  addMonthsTo,
  clampDate,
  fullDate,
  longDate,
  MONTH_NAMES,
  MONTH_SHORT,
  monthGrid,
  monthTitle,
  parseDate,
  toYm,
  toYmd,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  weekdayIndex,
} from '@/lib/calendar';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useNarrow } from '@/lib/use-media';
import { cn } from '@/lib/utils';

type Mode = 'day' | 'month';

type CalendarProps = {
  mode: Mode;
  value: string;
  min: string | undefined;
  max: string | undefined;
  today: string;
  clearable: boolean;
  title: string;
  onPick: (value: string) => void;
  onClear: () => void;
};

/** The month or year being looked at moves with a short slide, so it is clear where you went. */
function Grid({ children, k, back }: { children: React.ReactNode; k: string; back: boolean }) {
  return (
    <div
      key={k}
      className={cn(
        'animate-in fade-in-0 duration-200',
        back ? 'slide-in-from-left-3' : 'slide-in-from-right-3',
      )}
    >
      {children}
    </div>
  );
}

/**
 * The calendar itself. Arrow keys move by day and week, Page Up and Page Down by month, Home and
 * End to the start and end of the week, Enter or Space picks. Days outside the allowed range are
 * disabled. Mounted only while open, so it always starts at the chosen day (or today).
 */
function Calendar({
  mode,
  value,
  min,
  max,
  today,
  clearable,
  title,
  onPick,
  onClear,
}: CalendarProps) {
  const start = clampDate(parseDate(value) && mode === 'day' ? value : today, min, max);
  const [focus, setFocus] = useState(start);
  const [view, setView] = useState<'days' | 'months'>(mode === 'month' ? 'months' : 'days');
  const [year, setYear] = useState(parseDate(value)?.year ?? parseDate(today)?.year ?? 2026);
  const [back, setBack] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const f = parseDate(focus) as { year: number; month: number; day: number };

  // after a keyboard move the day that is now current takes the focus
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    root.current?.querySelector<HTMLElement>(`[data-ymd="${focus}"]`)?.focus();
  }, [focus]);

  // on open the chosen (or current) day takes the focus
  useEffect(() => {
    const target =
      root.current?.querySelector<HTMLElement>('[data-selected="true"]') ??
      root.current?.querySelector<HTMLElement>(
        '[tabindex="0"][data-ymd], [tabindex="0"][data-month]',
      );
    target?.focus({ preventScroll: true });
  }, []);

  const go = (ymd: string) => {
    const next = clampDate(ymd, min, max);
    moved.current = true;
    setBack(next < focus);
    setFocus(next);
  };

  function onKeyDown(event: KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => go(addDaysTo(focus, -1)),
      ArrowRight: () => go(addDaysTo(focus, 1)),
      ArrowUp: () => go(addDaysTo(focus, -7)),
      ArrowDown: () => go(addDaysTo(focus, 7)),
      PageUp: () => go(addMonthsTo(focus, event.shiftKey ? -12 : -1)),
      PageDown: () => go(addMonthsTo(focus, event.shiftKey ? 12 : 1)),
      Home: () => go(addDaysTo(focus, -weekdayIndex(f.year, f.month, f.day))),
      End: () => go(addDaysTo(focus, 6 - weekdayIndex(f.year, f.month, f.day))),
    };
    const run = keys[event.key];
    if (run && view === 'days') {
      event.preventDefault();
      run();
    }
  }

  const shiftMonth = (delta: number) => {
    setBack(delta < 0);
    setFocus((current) => clampDate(addMonthsTo(current, delta), min, max));
  };
  const shiftYear = (delta: number) => {
    setBack(delta < 0);
    setYear((y) => y + delta);
  };

  // a month is out of range when it lies wholly before min or after max (both may be 'YYYY-MM')
  const monthDisabled = (y: number, month: number) => {
    const ym = toYm(y, month);
    return Boolean((max && ym > max.slice(0, 7)) || (min && ym < min.slice(0, 7)));
  };

  const header = (
    <div className="flex items-center justify-between gap-1 pb-2">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={view === 'months' ? t.dash.calendar.prevYear : t.dash.calendar.prevMonth}
        onClick={() => (view === 'months' ? shiftYear(-1) : shiftMonth(-1))}
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Button>
      <button
        type="button"
        onClick={() => {
          setYear(f.year);
          setView((v) => (v === 'days' ? 'months' : 'days'));
        }}
        disabled={mode === 'month'}
        aria-live="polite"
        className="min-h-10 flex-1 rounded-xl px-3 text-center font-display text-base font-semibold transition-colors hover:bg-accent disabled:hover:bg-transparent"
      >
        {view === 'months' ? year : monthTitle(f.year, f.month)}
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={view === 'months' ? t.dash.calendar.nextYear : t.dash.calendar.nextMonth}
        onClick={() => (view === 'months' ? shiftYear(1) : shiftMonth(1))}
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the arrow keys of a calendar are handled on its container
    <div ref={root} onKeyDown={onKeyDown} className="grid gap-1 p-1">
      <span className="sr-only">{title}</span>
      {header}
      {view === 'days' ? (
        <Grid k={`${f.year}-${f.month}`} back={back}>
          <table aria-label={monthTitle(f.year, f.month)} className="w-full border-collapse">
            <thead>
              <tr>
                {WEEKDAY_SHORT.map((short, i) => (
                  <th
                    key={short}
                    scope="col"
                    className="pb-1 text-center text-xs font-bold text-muted-foreground"
                  >
                    <abbr title={WEEKDAY_LONG[i]} className="no-underline">
                      {short}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthGrid(f.year, f.month).map((row) => (
                <tr key={row[0]?.ymd}>
                  {row.map((cell) => {
                    const selected = cell.ymd === value;
                    const off = Boolean((min && cell.ymd < min) || (max && cell.ymd > max));
                    return (
                      <td key={cell.ymd} className="p-0.5 text-center">
                        <button
                          type="button"
                          data-ymd={cell.ymd}
                          data-selected={selected}
                          tabIndex={cell.ymd === focus ? 0 : -1}
                          disabled={off}
                          aria-label={fullDate(cell.ymd)}
                          aria-pressed={selected}
                          aria-current={cell.ymd === today ? 'date' : undefined}
                          onClick={() => onPick(cell.ymd)}
                          className={cn(
                            'num mx-auto flex size-10 items-center justify-center rounded-xl text-sm font-bold transition-[background-color,color,transform] duration-100 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 active:scale-95 sm:size-9',
                            !cell.inMonth && 'text-muted-foreground/70 font-medium',
                            cell.ymd === today &&
                              !selected &&
                              'ring-2 ring-primary-text/60 ring-inset',
                            selected
                              ? 'bg-primary text-primary-foreground clay-flat'
                              : 'hover:bg-accent',
                            off && 'pointer-events-none opacity-30',
                          )}
                        >
                          {cell.day}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Grid>
      ) : (
        <Grid k={`y${year}`} back={back}>
          <fieldset className="m-0 grid min-w-0 grid-cols-3 gap-1.5 border-0 p-0">
            <legend className="sr-only">{year}</legend>
            {MONTH_NAMES.map((name, i) => {
              const ym = toYm(year, i + 1);
              const selected = value.slice(0, 7) === ym;
              const off = monthDisabled(year, i + 1);
              return (
                <button
                  key={name}
                  type="button"
                  data-month={ym}
                  data-selected={selected}
                  tabIndex={
                    selected || (!value && i === (parseDate(today)?.month ?? 1) - 1) ? 0 : -1
                  }
                  disabled={off}
                  aria-pressed={selected}
                  aria-label={`${name} ${year}`}
                  onClick={() => {
                    if (mode === 'month') onPick(ym);
                    else {
                      const next = clampDate(toYmd(year, i + 1, Math.min(f.day, 28)), min, max);
                      setBack(next < focus);
                      setFocus(next);
                      setView('days');
                    }
                  }}
                  className={cn(
                    'min-h-12 rounded-xl text-sm font-bold transition-[background-color,color,transform] duration-100 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 active:scale-95',
                    selected ? 'bg-primary text-primary-foreground clay-flat' : 'hover:bg-accent',
                    ym === today.slice(0, 7) &&
                      !selected &&
                      'ring-2 ring-primary-text/60 ring-inset',
                    off && 'pointer-events-none opacity-30',
                  )}
                >
                  {MONTH_SHORT[i]}
                </button>
              );
            })}
          </fieldset>
        </Grid>
      )}
      <div className="mt-1 flex items-center justify-between gap-2 border-t pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onPick(mode === 'month' ? today.slice(0, 7) : clampDate(today, min, max))}
        >
          {mode === 'month' ? t.dash.calendar.thisMonth : t.dash.calendar.today}
        </Button>
        {clearable && value ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <X className="size-4" aria-hidden="true" />
            {t.dash.calendar.clear}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export type DateFieldProps = {
  /** 'YYYY-MM-DD' (day) or 'YYYY-MM' (month); '' for nothing chosen */
  value: string;
  onValueChange: (value: string) => void;
  mode?: Mode;
  min?: string;
  max?: string;
  /** The business day "today" from the server; the device clock is only the fallback */
  today?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
};

/**
 * The date picker of the dashboard (D108), in place of the browser's own date and month inputs:
 * a button that shows the date in words and opens a calendar with a short slide between months,
 * a month and year view, "Hari ini", and keyboard and screen reader support. On a phone the
 * calendar opens as a sheet from the bottom. Days are plain text ('YYYY-MM-DD'), so no time zone
 * can move one.
 */
export function DateField({
  value,
  onValueChange,
  mode = 'day',
  min,
  max,
  today,
  id,
  placeholder,
  disabled,
  clearable = false,
  className,
  ...aria
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const narrow = useNarrow();
  const now = today ?? businessDateOf(new Date());
  const shown = parseDate(value)
    ? mode === 'month'
      ? monthTitle(parseDate(value)?.year ?? 0, parseDate(value)?.month ?? 1)
      : longDate(value)
    : null;
  const title =
    aria['aria-label'] ?? (mode === 'month' ? t.dash.calendar.pickMonth : t.dash.calendar.pickDate);

  const close = () => setOpen(false);
  const calendar = (
    <Calendar
      mode={mode}
      value={value}
      min={min}
      max={max}
      today={now}
      clearable={clearable}
      title={title}
      onPick={(next) => {
        onValueChange(next);
        close();
      }}
      onClear={() => {
        onValueChange('');
        close();
      }}
    />
  );

  const trigger = (
    <button
      type="button"
      id={id}
      data-slot="date-trigger"
      aria-haspopup="dialog"
      aria-expanded={open}
      disabled={disabled}
      onClick={narrow ? () => setOpen((o) => !o) : undefined}
      className={cn(
        'group flex h-12 w-full min-w-0 items-center gap-2 clay-inset rounded-2xl border border-input bg-card px-4 text-left text-base outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-expanded:border-ring aria-expanded:ring-[3px] aria-expanded:ring-ring/30 aria-[invalid=true]:border-destructive md:text-sm',
        !shown && 'text-muted-foreground',
        className,
      )}
      {...aria}
    >
      <CalendarDays
        className="size-4 shrink-0 text-muted-foreground transition-colors group-aria-expanded:text-primary-text"
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{shown ?? placeholder ?? title}</span>
    </button>
  );

  return narrow ? (
    <>
      {trigger}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[90dvh]">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="sr-only">{title}</SheetDescription>
          </SheetHeader>
          <div className="mx-auto w-full max-w-sm px-4 pb-6">{calendar}</div>
        </SheetContent>
      </Sheet>
    </>
  ) : (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={12}
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="w-[19.5rem] p-3"
      >
        {calendar}
      </PopoverContent>
    </Popover>
  );
}
