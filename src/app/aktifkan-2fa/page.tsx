import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { TwoFactorSetup } from '@/components/auth/two-factor-setup';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser, homeFor } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export const metadata: Metadata = { title: t.twoFactor.title };

// Manager and SPV must switch on two factor before anything else. Reachable only until they have.
export default async function EnableTwoFactorPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.mustChangePassword) redirect('/ganti-sandi');
  if (!user.needsTotpSetup) redirect(homeFor(user.role));

  return (
    <AuthShell theme={await getTheme()} title={t.twoFactor.title} hint={t.twoFactor.intro}>
      <TwoFactorSetup username={user.username} />
    </AuthShell>
  );
}
