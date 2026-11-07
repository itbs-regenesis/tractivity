'use client';

import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { deviceLabel } from '@/components/account/devices-list';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { TrustedDeviceDto } from '@/lib/api-schemas';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

/** Browsers that skip the two factor code at sign in, with a way to stop trusting each one. */
export function TrustedDevicesList() {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const devices = useAsync(
    () => api<{ items: TrustedDeviceDto[] }>('GET', '/auth/trusted-devices'),
    [],
  );
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(device: TrustedDeviceDto) {
    const ok = await confirm({
      title: t.confirm.trusted.title,
      body: t.confirm.trusted.body,
      confirmLabel: t.confirm.trusted.confirm,
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(device.id);
    try {
      await api('DELETE', `/auth/trusted-devices/${device.id}`);
      toast({ title: t.trusted.revoked, tone: 'success' });
      devices.reload();
    } catch (e) {
      toast({ title: describeError(e), tone: 'error' });
    }
    setBusy(null);
  }

  if (devices.status === 'error') return <ErrorState onRetry={devices.reload} />;
  if (devices.status === 'loading') {
    return (
      <div className="grid gap-2" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-16 rounded-xl" />
      </div>
    );
  }
  if (devices.data.items.length === 0) {
    return <p className="text-sm text-muted-foreground">{t.trusted.empty}</p>;
  }

  return (
    <ul className="grid gap-2">
      {devices.data.items.map((device) => (
        <li
          key={device.id}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3"
        >
          <ShieldCheck className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-40">
            <p className="truncate font-medium">
              {deviceLabel(device.userAgent)}
              {device.current && (
                <span className="ml-2 text-xs font-semibold text-primary-text">
                  {t.account.thisDevice}
                </span>
              )}
            </p>
            <p className="text-sm break-words text-muted-foreground">
              {t.trusted.lastUsed} {formatDateTime(new Date(device.lastUsedAt))}
            </p>
            <p className="text-sm break-words text-muted-foreground">
              {t.trusted.until} {formatDateTime(new Date(device.expiresAt))}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="ml-auto min-h-12 min-w-12"
            disabled={busy === device.id}
            onClick={() => revoke(device)}
          >
            {t.trusted.revoke}
          </Button>
        </li>
      ))}
    </ul>
  );
}
