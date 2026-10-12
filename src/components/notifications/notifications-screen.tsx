'use client';

import Link from 'next/link';
import { ListShell } from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { NotificationDto } from '@/lib/api-schemas-requests';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { usePagedList } from '@/lib/use-paged-list';
import { cn } from '@/lib/utils';

const NO_QUERY = {};

/** Where a notification leads, by who is reading it and what it is about. */
function target(audience: 'ba' | 'spv', n: NotificationDto): string | null {
  if (typeof n.data.requestId !== 'string') return null;
  return audience === 'ba' ? '/ba/permintaan' : '/spv/persetujuan';
}

export function NotificationsScreen({ audience }: { audience: 'ba' | 'spv' }) {
  const list = usePagedList<NotificationDto>('/notifications', NO_QUERY);
  const unread = list.items.filter((n) => n.readAt === null).length;

  async function markAll() {
    await api('POST', '/notifications/read', { body: { all: true } });
    await list.reload();
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.inbox.title}</h1>
        {unread > 0 && (
          <Button type="button" variant="outline" onClick={markAll}>
            {t.inbox.markAll}
          </Button>
        )}
      </div>
      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={false}
      >
        <ul className="grid grid-cols-1 gap-2">
          {list.items.map((n) => {
            const href = target(audience, n);
            const body = (
              <>
                <span className="flex items-center gap-2">
                  {n.readAt === null && (
                    <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  )}
                  <span
                    className={cn(
                      'min-w-0 font-semibold [overflow-wrap:anywhere]',
                      n.readAt !== null && 'font-medium',
                    )}
                  >
                    {n.title}
                  </span>
                </span>
                <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                  {n.body}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(new Date(n.createdAt))}
                </span>
              </>
            );
            return (
              <li key={n.id}>
                {href ? (
                  <Link
                    href={href}
                    onClick={() => {
                      if (n.readAt === null) {
                        void api('POST', '/notifications/read', { body: { ids: [n.id] } });
                      }
                    }}
                    className="block rounded-xl border bg-card px-4 py-3 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="rounded-xl border bg-card px-4 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
        {list.hasMore && (
          <Button
            type="button"
            variant="outline"
            disabled={list.loadingMore}
            onClick={() => list.loadMore()}
          >
            {t.history.loadMore}
          </Button>
        )}
      </ListShell>
    </div>
  );
}
