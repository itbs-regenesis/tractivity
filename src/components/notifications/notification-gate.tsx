'use client';

import { Bell } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { NotificationConfigDto } from '@/lib/api-schemas-notify';
import { idNotify as n } from '@/lib/i18n/id-notify';
import {
  dismissPrompt,
  enablePush,
  notificationPermission,
  promptDismissed,
  syncPush,
} from '@/lib/push-client';

/**
 * Two quiet jobs on the signed in screens (D147). A device that already agreed is linked to the
 * person who is signed in now (a shared tablet changes hands), without asking anything. A device
 * that has not been asked yet gets one polite prompt on the home screen, never a browser dialog
 * out of the blue: the browser's own permission dialog opens only when the person says yes. A
 * "later" answer is remembered for a week.
 */
export function NotificationGate({ staff }: { staff: boolean }) {
  const pathname = usePathname();
  const [config, setConfig] = useState<NotificationConfigDto | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const onHome = pathname === '/ba' || pathname === '/dasbor';

  useEffect(() => {
    let alive = true;
    (async () => {
      const permission = notificationPermission();
      if (permission === 'unsupported' || permission === 'denied') return;
      try {
        const found = await api<NotificationConfigDto>('GET', '/notifications');
        if (!alive || !found.configured) return;
        setConfig(found);
        if (permission === 'granted') await syncPush();
        else if (!promptDismissed()) setShow(true);
      } catch {
        // no network now: nothing to ask, nothing to sync
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!show || !config?.publicKey || !onHome) return null;
  const publicKey = config.publicKey;

  async function yes() {
    setBusy(true);
    await enablePush(publicKey);
    setBusy(false);
    setShow(false);
    dismissPrompt();
  }

  return (
    <section
      aria-label={n.prompt.title}
      className="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] bg-card px-4 py-3 clay-flat"
    >
      <Bell className="size-5 shrink-0 text-primary-text" aria-hidden="true" />
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
        <h2 className="font-heading text-sm font-bold">{n.prompt.title}</h2>
        <p className="text-sm text-muted-foreground">
          {staff ? n.prompt.bodyStaff : n.prompt.body}
        </p>
      </div>
      <div className="flex gap-2">
        <Button type="button" onClick={yes} loading={busy}>
          {n.prompt.yes}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            dismissPrompt();
            setShow(false);
          }}
        >
          {n.prompt.later}
        </Button>
      </div>
    </section>
  );
}
