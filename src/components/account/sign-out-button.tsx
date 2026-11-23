'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { useOptionalSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { clearShell } from '@/lib/offline/shell';
import { forgetDevice } from '@/lib/push-client';
import { markLeaving } from '@/lib/session-flag';

/**
 * Signing out asks first, in every role. For a DA whose work queue still holds something, the
 * dialog says exactly what happens to it: the queue belongs to the user and stays on this tablet
 * (D52), so nothing is lost, but it is only sent after the same DA signs in again with a signal.
 */
export function SignOutButton({ variant = 'staff' }: { variant?: 'ba' | 'staff' }) {
  const router = useRouter();
  const sync = useOptionalSync();
  const { confirm, decide } = useConfirm();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await forgetDevice();
      await clearShell();
      await api('POST', '/auth/logout');
    } finally {
      // Whatever happened to the request, leave the signed in screens.
      markLeaving();
      router.replace('/login');
      router.refresh();
    }
  }

  async function waitForSync() {
    if (!sync) return;
    await sync.flushNow();
    const left = await sync.counts();
    if (left.pending + left.failed === 0) {
      toast({
        tone: 'success',
        title: t.confirm.signOut.synced,
        body: t.confirm.signOut.syncedBody,
      });
    } else {
      toast({
        tone: 'info',
        title: t.confirm.signOut.stillWaiting,
        body: t.confirm.signOut.stillWaitingBody,
      });
    }
  }

  async function request() {
    const left = sync ? await sync.counts() : { pending: 0, failed: 0 };
    if (left.pending + left.failed > 0) {
      const summary = [
        left.pending > 0 ? fill(t.confirm.signOut.pendingCount, { n: left.pending }) : '',
        left.failed > 0 ? fill(t.confirm.signOut.failedCount, { n: left.failed }) : '',
      ]
        .filter(Boolean)
        .join(' ');
      const decision = await decide({
        title: t.confirm.signOut.pendingTitle,
        body: fill(t.confirm.signOut.pendingBody, { summary }),
        confirmLabel: t.confirm.signOut.wait,
        secondary: { label: t.confirm.signOut.leaveAnyway, tone: 'danger' },
      });
      if (decision === 'confirm') await waitForSync();
      if (decision === 'secondary') await signOut();
      return;
    }
    const ok = await confirm({
      title: t.confirm.signOut.title,
      body: variant === 'ba' ? t.confirm.signOut.bodyBa : t.confirm.signOut.body,
      confirmLabel: t.confirm.signOut.confirm,
    });
    if (ok) await signOut();
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      onClick={request}
      disabled={busy}
      className="w-full"
    >
      <LogOut aria-hidden="true" />
      {busy ? t.auth.loggingOut : t.auth.logout}
    </Button>
  );
}
