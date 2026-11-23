'use client';

import { Fingerprint, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { PasskeyDto } from '@/lib/api-schemas-auth';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { passkeysAvailable, registerThisDevice, wasCancelled } from '@/lib/passkey-client';
import { useAsync } from '@/lib/use-async';

/**
 * Register this device for fingerprint or face sign in, and see or revoke the registered ones.
 * Offered only after a normal password sign in (the person is on the account page) and only where
 * the browser and the device support it.
 */
export function PasskeyCard() {
  const { confirm } = useConfirm();
  const labelId = useId();
  const list = useAsync(() => api<{ items: PasskeyDto[] }>('GET', '/auth/passkeys'), []);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [label, setLabel] = useState<string>(t.passkey.labelDefault);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void passkeysAvailable().then((ok) => {
      if (alive) setAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    setBusy('register');
    setProblem(null);
    setMessage(null);
    try {
      await registerThisDevice(label.trim());
      setMessage(t.passkey.registered);
      list.reload();
    } catch (error) {
      setProblem(wasCancelled(error) ? t.passkey.cancelled : describeError(error));
    }
    setBusy(null);
  }

  async function revoke(passkey: PasskeyDto) {
    const ok = await confirm({
      title: t.confirm.passkey.title,
      body: t.confirm.passkey.body,
      confirmLabel: t.confirm.passkey.confirm,
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(passkey.id);
    setProblem(null);
    setMessage(null);
    try {
      await api('DELETE', `/auth/passkeys/${passkey.id}`);
      setMessage(t.passkey.revoked);
      list.reload();
    } catch (error) {
      setProblem(describeError(error));
    }
    setBusy(null);
  }

  if (list.status === 'error') return <ErrorState onRetry={list.reload} />;
  if (list.status === 'loading' || available === null) {
    return (
      <div className="grid gap-2" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-16 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {available ? (
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={labelId}>{t.passkey.labelField}</Label>
            <Input
              id={labelId}
              value={label}
              maxLength={60}
              onChange={(event) => setLabel(event.target.value)}
              aria-describedby={`${labelId}-hint`}
            />
            <p id={`${labelId}-hint`} className="text-xs text-muted-foreground">
              {t.passkey.labelHint}
            </p>
          </div>
          <Button
            type="button"
            className="h-auto min-h-12 whitespace-normal py-2 text-center"
            loading={busy === 'register'}
            disabled={label.trim().length < 2}
            onClick={() => void enable()}
          >
            <Fingerprint className="size-5" aria-hidden="true" />
            {t.passkey.enable}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t.passkey.unsupported}</p>
      )}

      {problem ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {problem}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">
          {message}
        </p>
      ) : null}

      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">{t.passkey.list}</h3>
        {list.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.passkey.empty}</p>
        ) : (
          <ul className="grid gap-2">
            {list.data.items.map((passkey) => (
              <li
                key={passkey.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3"
              >
                <Fingerprint className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate font-medium">{passkey.deviceLabel}</p>
                  <p className="text-sm break-words text-muted-foreground">
                    {t.passkey.addedOn} {formatDateTime(new Date(passkey.createdAt))}
                    {' · '}
                    {passkey.lastUsedAt
                      ? `${t.passkey.lastUsed} ${formatDateTime(new Date(passkey.lastUsedAt))}`
                      : t.passkey.neverUsed}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="ml-auto min-h-12 min-w-12"
                  disabled={busy === passkey.id}
                  onClick={() => void revoke(passkey)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t.passkey.revoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t.passkey.changePhone}</p>
    </div>
  );
}
