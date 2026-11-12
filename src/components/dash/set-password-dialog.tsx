'use client';

import { Dices, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { MIN_PASSWORD_LENGTH } from '@/domain/password';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { copyText } from '@/lib/browser-files';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { FormDialog } from './form-dialog';

const a = t.admin.system.password;

// No look-alike characters, so the password can be read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/**
 * The Superadmin chooses a password for any account. The password goes to the server once, over
 * the signed in connection, and is never shown again by the system: it is only on this screen
 * while the Superadmin types or generates it, to hand to its owner.
 */
export function SetPasswordDialog({
  user,
  onClose,
  onDone,
}: {
  user: { id: string; fullName: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(a.policy);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/users/${user.id}/set-password`, { body: { password } });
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
      <Field label={a.label} hint={a.policy}>
        <div className="flex items-center gap-2">
          <Input
            type={shown ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            className="font-mono"
            required
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={shown ? a.hide : a.show}
            aria-pressed={shown}
            onClick={() => setShown((v) => !v)}
          >
            {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        </div>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            const generated = randomPassword();
            setPassword(generated);
            setShown(true);
            void copyText(generated);
          }}
        >
          <Dices aria-hidden="true" />
          {a.generate}
        </Button>
      </div>
    </FormDialog>
  );
}
