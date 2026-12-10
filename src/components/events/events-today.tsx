'use client';

import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api-client';
import type { EventListDto } from '@/lib/api-schemas-events';
import { idEvents as e } from '@/lib/i18n/id-events';
import { useAsync } from '@/lib/use-async';

/** Today's events at the DA's stores. Shows nothing without a signal or without an event. */
export function EventsToday({ date }: { date: string }) {
  const { status, data } = useAsync(
    () => api<EventListDto>('GET', '/events', { query: { from: date, to: date } }),
    [date],
  );
  if (status !== 'ready' || data.items.length === 0) return null;
  return (
    <Link
      href="/ba/kalender"
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-card px-4 py-3 clay-flat clay-interactive"
    >
      <CalendarDays className="size-6 shrink-0 text-primary-text" aria-hidden="true" />
      <span className="grid min-w-0 flex-1">
        <span className="font-semibold">{e.todayCard}</span>
        <span className="truncate text-sm text-muted-foreground">
          {data.items.map((item) => item.name).join(', ')}
        </span>
      </span>
    </Link>
  );
}
