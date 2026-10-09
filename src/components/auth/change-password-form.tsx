'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { PasswordField } from '@/components/auth/password-field';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { id as t } from '@/lib/i18n/id';

/** Used for the forced change after a temporary password, and from the account page. */
export function ChangePasswordForm({ forced }: { forced: boolean }) {
  const router = useRouter();
  const messageId = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (next !== again) {
      setError(t.auth.mismatch);
      return;
    }
    setBusy(true);
    try {
      await api('POST', '/auth/change-password', {
        body: { currentPassword: current, newPassword: next },
      });
      if (forced) {
        router.replace('/');
        router.refresh();
        return;
      }
      setDone(true);
      setCurrent('');
      setNext('');
      setAgain('');
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <PasswordField
        label={t.auth.currentPassword}
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
        autoFocus={forced}
      />
      <PasswordField
        label={t.auth.newPassword}
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        describedBy={messageId}
      />
      <PasswordField
        label={t.auth.confirmPassword}
        value={again}
        onChange={setAgain}
        autoComplete="new-password"
      />
      <p id={messageId} className="text-sm text-muted-foreground">
        {t.auth.rules}
      </p>
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">
          {t.auth.changed}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy || !current || !next || !again}>
        {busy ? t.auth.submitting : t.auth.changeSubmit}
      </Button>
    </form>
  );
}
