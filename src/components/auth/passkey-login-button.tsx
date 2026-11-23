'use client';

import { Fingerprint } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { describeError } from '@/lib/api-error-message';
import { id as t } from '@/lib/i18n/id';
import { passkeysAvailable, signInWithPasskey, wasCancelled } from '@/lib/passkey-client';

/**
 * "Masuk dengan sidik jari atau wajah". Shown only where the browser can do it; the person is
 * never asked to type a username first (the device offers the credential it holds). The password
 * form above it always works.
 */
export function PasskeyLoginButton({
  onSignedIn,
  onError,
  disabled,
}: {
  onSignedIn: () => void;
  onError: (message: string | null) => void;
  disabled?: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void passkeysAvailable().then((ok) => {
      if (alive) setAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!available) return null;

  async function start() {
    if (busy) return;
    setBusy(true);
    onError(null);
    try {
      await signInWithPasskey();
      onSignedIn();
    } catch (error) {
      onError(wasCancelled(error) ? t.passkey.cancelled : describeError(error));
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="h-auto min-h-12 whitespace-normal py-2 text-center"
      loading={busy}
      disabled={disabled}
      onClick={() => void start()}
    >
      <Fingerprint className="size-5" aria-hidden="true" />
      {t.passkey.loginButton}
    </Button>
  );
}
