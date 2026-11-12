'use client';

import { useEffect, useState } from 'react';

import { formatTime, formatWeekdayDate } from '@/lib/format';

/**
 * The time, the day and the date in Jakarta, for the sidebar. It is the device clock and only for
 * looking at: nothing the system records is dated from it (the server decides every business
 * date). It renders nothing on the server so the first paint never disagrees with the browser, and
 * ticks once at the start of every minute.
 */
export function LiveClock({ className }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer: number;
    const tick = () => {
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(tick, 60_000 - (current.getTime() % 60_000) + 50);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className={className} aria-live="off">
      {now ? (
        <>
          <p className="num text-lg leading-none font-bold tracking-tight text-foreground">
            <time dateTime={now.toISOString()}>{formatTime(now)}</time>
          </p>
          <p className="mt-1 text-[0.6875rem] leading-tight text-muted-foreground">
            {formatWeekdayDate(now)}
          </p>
        </>
      ) : (
        <>
          <p className="h-[1.125rem] w-12 rounded bg-muted" aria-hidden="true" />
          <p className="mt-1 h-3 w-24 rounded bg-muted" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
