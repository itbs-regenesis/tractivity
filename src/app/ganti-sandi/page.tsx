import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export const metadata: Metadata = { title: t.auth.changeTitle };

// Reachable while a temporary password is still in place, which every other page refuses.
export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <AuthShell
      theme={await getTheme()}
      title={t.auth.changeTitle}
      hint={user.mustChangePassword ? t.auth.changeIntro : t.auth.changeIntroVoluntary}
    >
      <ChangePasswordForm forced={user.mustChangePassword} />
    </AuthShell>
  );
}
