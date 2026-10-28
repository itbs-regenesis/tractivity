'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { TotpSetupDto } from '@/lib/api-schemas';
import { id as t } from '@/lib/i18n/id';
import { QrCode } from './qr-code';

export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="grid gap-4">
      <h2 className="text-lg font-semibold">{t.twoFactor.recoveryTitle}</h2>
      <p className="text-sm text-muted-foreground">{t.twoFactor.recoveryBody}</p>
      <ul className="num grid grid-cols-2 gap-2 rounded-2xl bg-card clay-flat p-4 font-mono text-base">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button size="lg" onClick={onDone}>
        {t.twoFactor.recoveryDone}
      </Button>
    </div>
  );
}

/** Enrolment for Manager and SPV: scan, confirm the first code, then keep the recovery codes. */
export function TwoFactorSetup() {
  const router = useRouter();
  const codeId = useId();
  const [setup, setSetup] = useState<TotpSetupDto | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const started = useRef(false);

  const start = useCallback(() => {
    setLoadError(null);
    api<TotpSetupDto>('POST', '/auth/2fa/setup').then(setSetup).catch(setLoadError);
  }, []);

  useEffect(() => {
    // the secret is made once per page visit, even when React runs this effect twice in development
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ recoveryCodes: string[] }>('POST', '/auth/2fa/confirm', {
        body: { code },
      });
      setRecovery(result.recoveryCodes);
    } catch (e) {
      setError(describeError(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  if (recovery) {
    return (
      <RecoveryCodes
        codes={recovery}
        onDone={() => {
          router.replace('/');
          router.refresh();
        }}
      />
    );
  }
  if (loadError) return <ErrorState onRetry={start} />;
  if (!setup) return <Skeleton className="h-72 w-full rounded-xl" aria-label={t.common.loading} />;

  return (
    <form onSubmit={confirm} className="grid gap-5">
      <div className="grid justify-items-center gap-3">
        <p className="text-sm font-medium">{t.twoFactor.scan}</p>
        <QrCode modules={setup.modules} label={t.twoFactor.qrLabel} />
        <p className="text-center text-xs text-muted-foreground">{t.twoFactor.manual}</p>
        <p className="num rounded-md bg-muted px-3 py-2 font-mono text-sm break-all select-all">
          {setup.secret}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={codeId}>{t.twoFactor.enter}</Label>
        <Input
          id={codeId}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={busy || code.length !== 6}>
        {t.twoFactor.confirm}
      </Button>
    </form>
  );
}
