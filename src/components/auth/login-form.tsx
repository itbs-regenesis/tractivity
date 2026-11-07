'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { PasswordField } from '@/components/auth/password-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { useCooldown } from '@/lib/cooldown';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';

/** Password first; Manager and SPV are then asked for the code from their authenticator app. */
export function LoginForm() {
  const router = useRouter();
  const usernameId = useId();
  const codeId = useId();
  const errorId = useId();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false);
  /** How many days a browser can be remembered, as the server said when it asked for the code. */
  const [deviceDays, setDeviceDays] = useState(0);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cooldown = useCooldown();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/auth/login', {
        body: {
          username,
          password,
          ...(needCode && code.trim() !== '' && { code: code.trim() }),
          ...(needCode && remember && deviceDays > 0 && { rememberDevice: true }),
        },
      });
      // "/" sends each role to its home, or to the account setup steps
      router.replace('/');
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TOTP_REQUIRED') {
        const days = Number(e.details.trustedDeviceDays);
        setDeviceDays(Number.isFinite(days) ? days : 0);
        setNeedCode(true);
        setBusy(false);
        return;
      }
      setError(describeError(e));
      if (e instanceof ApiError && e.code === 'TOTP_INVALID') setCode('');
      else {
        setPassword('');
        setNeedCode(false);
        setCode('');
        setRemember(false);
      }
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {needCode ? (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">{t.auth.codeHint}</p>
          <Label htmlFor={codeId}>{t.auth.code}</Label>
          <Input
            id={codeId}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            inputMode="text"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            autoFocus
            aria-describedby={error ? errorId : undefined}
          />
          {deviceDays > 0 ? (
            <label className="flex min-h-12 items-start gap-3 py-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              <span className="grid gap-0.5">
                <span>{fill(t.auth.rememberDevice, { n: deviceDays })}</span>
                <span className="text-xs text-muted-foreground">{t.auth.rememberDeviceHint}</span>
              </span>
            </label>
          ) : null}
        </div>
      ) : (
        <>
          <div className="grid gap-2">
            <Label htmlFor={usernameId}>{t.auth.username}</Label>
            <Input
              id={usernameId}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              required
              autoFocus
              aria-describedby={error ? errorId : undefined}
            />
          </div>
          <PasswordField
            label={t.auth.password}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            {...(error && { describedBy: errorId })}
          />
        </>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        disabled={busy || cooldown > 0 || !username || !password || (needCode && !code.trim())}
      >
        {cooldown > 0
          ? fill(t.common.waitSeconds, { n: cooldown })
          : busy
            ? t.auth.submitting
            : needCode
              ? t.auth.codeSubmit
              : t.auth.submit}
      </Button>
    </form>
  );
}
