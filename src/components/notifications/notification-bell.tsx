'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { id as t } from '@/lib/i18n/id';

const REFRESH_MS = 60_000;

/** The inbox link with an unread badge. Checks again every minute and when the tab returns. */
export function NotificationBell({ href }: { href: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => {
      api<{ count: number }>('GET', '/notifications/unread-count').then(
        (result) => alive && setCount(result.count),
        () => undefined, // a failed check just keeps the last number
      );
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const label = count > 0 ? `${t.inbox.open}, ${count} ${t.inbox.unread}` : t.inbox.open;
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href={href} aria-label={label}>
        <Bell className="size-5" aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold text-background"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    </Button>
  );
}
