'use client';

import { Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { SessionDto } from '@/lib/api-schemas';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

/** A short human label from a User-Agent string, e.g. "Chrome di Android". */
export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return t.account.thisDevice;
  const os = /Android/i.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/i.test(userAgent)
      ? 'iOS'
      : /Windows/i.test(userAgent)
        ? 'Windows'
        : /Mac OS/i.test(userAgent)
          ? 'macOS'
          : /Linux/i.test(userAgent)
            ? 'Linux'
            : '';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Chrome\//.test(userAgent)
      ? 'Chrome'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Peramban';
  return os ? `${browser} di ${os}` : browser;
}

export function DevicesList() {
  const { confirm } = useConfirm();
  const devices = useAsync(() => api<{ items: SessionDto[] }>('GET', '/auth/sessions'), []);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(device: SessionDto) {
    const ok = await confirm({
      title: t.confirm.device.title,
      body: t.confirm.device.body,
      confirmLabel: t.confirm.device.confirm,
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(device.id);
    setProblem(null);
    setMessage(null);
    try {
      await api('DELETE', `/auth/sessions/${device.id}`);
      setMessage(t.account.revoked);
      devices.reload();
    } catch (e) {
      setProblem(describeError(e));
    }
    setBusy(null);
  }

  if (devices.status === 'error') return <ErrorState onRetry={devices.reload} />;
  if (devices.status === 'loading') {
    return (
      <div className="grid gap-2" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <ul className="grid gap-2">
        {devices.data.items.map((device) => (
          <li
            key={device.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3"
          >
            <Smartphone className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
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
                {t.account.lastActive} {formatDateTime(new Date(device.lastSeenAt))}
              </p>
            </div>
            {!device.current && (
              <Button
                type="button"
                variant="outline"
                className="ml-auto min-h-12 min-w-12"
                disabled={busy === device.id}
                onClick={() => revoke(device)}
              >
                {t.account.revoke}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {message && (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
