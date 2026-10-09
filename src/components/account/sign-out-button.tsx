'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { id as t } from '@/lib/i18n/id';

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await api('POST', '/auth/logout');
    } finally {
      // Whatever happened to the request, leave the signed in screens.
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      onClick={signOut}
      disabled={busy}
      className="w-full"
    >
      <LogOut aria-hidden="true" />
      {busy ? t.auth.loggingOut : t.auth.logout}
    </Button>
  );
}
