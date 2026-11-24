'use client';

import { useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { isValidUsername, normalizeUsername, USERNAME_MAX } from '@/domain/username';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { fill } from '@/lib/i18n/fill';
import { id as tt } from '@/lib/i18n/id';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { FormDialog } from './form-dialog';

const a = t.admin.system.username;

/**
 * The Superadmin changes the sign in name of an account (R12). The reason is required and goes to
 * the audit log with the old and the new name. A confirmation says what will happen before anything
 * is sent: the account stays the same, its passkeys keep working, and the person is signed out.
 */
export function ChangeUsernameDialog({
  user,
  isSelf,
  onClose,
  onDone,
}: {
  user: { id: string; fullName: string; username: string };
  isSelf: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [username, setUsername] = useState(user.username);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const next = normalizeUsername(username);
    if (!isValidUsername(next)) {
      setError(tt.validation.bad_username ?? '');
      return;
    }
    if (next === user.username) {
      setError(tt.validation.unchanged ?? '');
      return;
    }
    if (reason.trim().length < 3) {
      setError(tt.validation.required ?? '');
      return;
    }
    const ok = await confirm({
      title: fill(a.title, { name: user.fullName }),
      body: `${user.username} menjadi ${next}. ${a.body}${isSelf ? ` ${a.self}` : ''}`,
      confirmLabel: a.save,
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/users/${user.id}/username`, {
        body: { username: next, reason: reason.trim() },
      });
      toast({ tone: 'success', title: a.saved });
      onDone();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title={fill(a.title, { name: user.fullName })}
      description={a.body}
      busy={busy}
      error={error}
      submitLabel={a.save}
      onClose={onClose}
      onSubmit={() => void save()}
    >
      <p className="text-sm text-muted-foreground">
        {a.current}: <span className="font-mono font-medium text-foreground">{user.username}</span>
      </p>
      <Field label={a.label} hint={a.hint}>
        <Input
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={USERNAME_MAX}
          className="font-mono"
          required
        />
      </Field>
      <Field label={a.reason} hint={a.reasonHint}>
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={a.reasonPlaceholder}
          maxLength={300}
          required
        />
      </Field>
      {isSelf ? <p className="text-sm text-warning">{a.self}</p> : null}
    </FormDialog>
  );
}
