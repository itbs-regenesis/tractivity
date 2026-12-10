import { useEffect, useRef } from 'react';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { type DaFigures, weeksOf } from '@/domain/da-analytics';
import type { BusinessDate } from '@/domain/dates';
import { formatBusinessDate, formatNumber, formatRupiah, formatRupiahShort } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idAnalytics as a } from '@/lib/i18n/id-analytics';
import { cn } from '@/lib/utils';

/** "7-10 Des", or "30 Nov - 6 Des" when the week crosses a month. */
function weekLabel(from: BusinessDate, to: BusinessDate): string {
  if (from === to) return formatBusinessDate(from, 'short');
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const start = sameMonth ? String(Number(from.slice(8))) : formatBusinessDate(from, 'short');
  return `${start}${sameMonth ? '-' : ' - '}${formatBusinessDate(to, 'short')}`;
}

/**
 * Sales per week as columns, the tallest week full height. Plain boxes, no chart library: the same
 * screen is in the DA app. The week still running is drawn dashed, so it does not read as a fall.
 */
export function WeeklyChart({
  daily,
  from,
  to,
  today,
}: {
  daily: DaFigures['daily'];
  from: BusinessDate;
  to: BusinessDate;
  today: BusinessDate;
}) {
  const weeks = weeksOf(daily, from, to);
  const max = Math.max(1, ...weeks.map((w) => w.valueIdr));
  const list = useRef<HTMLOListElement>(null);

  // with more weeks than fit, the newest ones are the ones to see first
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new period moves back to its end
  useEffect(() => {
    const region = list.current?.parentElement;
    if (region) region.scrollLeft = region.scrollWidth;
  }, [from, to]);
  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="text-base font-semibold">{a.weekly}</h3>
      <ScrollRegion label={a.weekly} className="rounded-2xl bg-muted/40">
        <ol ref={list} className="flex min-w-full items-end gap-2 p-3">
          {weeks.map((week) => {
            const running = week.to === today;
            return (
              <li key={week.from} className="grid min-w-20 flex-1 justify-items-center gap-1">
                <span className="num text-xs font-bold whitespace-nowrap">
                  <span aria-hidden="true">{formatRupiahShort(week.valueIdr)}</span>
                  <span className="sr-only">{formatRupiah(week.valueIdr)}</span>
                </span>
                <span
                  className="flex h-32 w-full items-end justify-center border-b border-border"
                  aria-hidden="true"
                >
                  <span
                    className={cn(
                      'block w-full max-w-12 rounded-t-lg',
                      running
                        ? 'border-2 border-b-0 border-dashed border-primary bg-primary/30'
                        : 'bg-primary',
                    )}
                    style={{ height: week.valueIdr === 0 ? 0 : `${(week.valueIdr / max) * 100}%` }}
                  />
                </span>
                <span className="num text-xs font-semibold whitespace-nowrap">
                  {weekLabel(week.from, week.to)}
                </span>
                <span className="num text-xs whitespace-nowrap text-muted-foreground">
                  {fill(a.units, { n: formatNumber(week.units) })}
                </span>
                {running ? <span className="sr-only">{a.weekRunning}</span> : null}
              </li>
            );
          })}
        </ol>
      </ScrollRegion>
      {weeks.some((w) => w.to === today) ? (
        <p className="text-xs text-muted-foreground">{a.weeklyNote}</p>
      ) : null}
    </div>
  );
}
