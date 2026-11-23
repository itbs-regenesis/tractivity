'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { PasskeyLoginButton } from '@/components/auth/passkey-login-button';
import { PasswordField } from '@/components/auth/password-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { useCooldown } from '@/lib/cooldown';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';

/**
 * Username and password only (R3.1). The fingerprint or face button is an optional second way in
 * and shows only where the browser supports it; the password always works.
 */
export function LoginForm({ notice }: { notice?: string | null }) {
  const router = useRouter();
  const usernameId = useId();
  const errorId = useId();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cooldown = useCooldown();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/auth/login', { body: { username, password } });
      // "/" sends each role to its home, or to the account setup steps
      router.replace('/');
      router.refresh();
    } catch (e) {
      setError(describeError(e));
      setPassword('');
      setBusy(false);
    }
  }

  function signedIn() {
    router.replace('/');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {notice ? (
        <p role="status" className="rounded-md bg-secondary px-3 py-2 text-sm text-foreground">
          {notice}
        </p>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={usernameId}>{t.auth.username}</Label>
        <Input
          id={usernameId}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username webauthn"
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
      {error && (
        <p
          id={errorId}
          role="alert"
          className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy || cooldown > 0 || !username || !password}>
        {cooldown > 0
          ? fill(t.common.waitSeconds, { n: cooldown })
          : busy
            ? t.auth.submitting
            : t.auth.submit}
      </Button>
      <PasskeyLoginButton onSignedIn={signedIn} onError={setError} disabled={busy} />
    </form>
  );
}
