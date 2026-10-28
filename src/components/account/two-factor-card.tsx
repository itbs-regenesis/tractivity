'use client';

import { type FormEvent, useId, useState } from 'react';
import { RecoveryCodes } from '@/components/auth/two-factor-setup';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

type Status = { enabled: boolean; recoveryCodesLeft: number };

/** Two factor status for Manager and SPV, with new recovery codes on request. */
export function TwoFactorCard({ username }: { username: string }) {
  const { confirm } = useConfirm();
  const codeId = useId();
  const status = useAsync(() => api<Status>('GET', '/auth/2fa'), []);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function regenerate(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const ok = await confirm({
      title: t.confirm.recovery.title,
      body: t.confirm.recovery.body,
      confirmLabel: t.confirm.recovery.confirm,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ recoveryCodes: string[] }>('POST', '/auth/2fa/recovery-codes', {
        body: { code },
      });
      setCodes(result.recoveryCodes);
      setCode('');
      status.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (codes) {
    return <RecoveryCodes codes={codes} username={username} onDone={() => setCodes(null)} />;
  }
  if (status.status !== 'ready') return null;
  return (
    <div className="grid gap-4">
      <p className="text-sm">
        <span className="font-medium">{t.twoFactor.status}: </span>
        {status.data.enabled ? t.twoFactor.enabled : t.common.none}
        {status.data.enabled
          ? `, ${fill(t.twoFactor.recoveryLeft, { n: status.data.recoveryCodesLeft })}`
          : ''}
      </p>
      {status.data.enabled ? (
        <form onSubmit={regenerate} className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t.twoFactor.regenerateHint}</p>
          <Label htmlFor={codeId}>{t.twoFactor.enter}</Label>
          <Input
            id={codeId}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
          />
          {error ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="outline" disabled={busy || code.length !== 6}>
            {t.twoFactor.regenerate}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
