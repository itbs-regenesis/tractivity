import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser, homeFor, isDatabaseDown, setupStepFor } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export const metadata: Metadata = { title: t.auth.loginTitle };

/** Why the person was sent here, from the `alasan` query value the idle guard adds. */
const NOTICES: Record<string, string> = {
  idle: t.session.endedIdle,
  absolute: t.session.endedAbsolute,
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ alasan?: string }>;
}) {
  const user = await getCurrentUser().catch((error: unknown) => {
    if (isDatabaseDown(error)) redirect('/gangguan');
    throw error;
  });
  if (user) redirect(setupStepFor(user) ?? homeFor(user.role));

  const { alasan } = await searchParams;
  return (
    <AuthShell theme={await getTheme()} title={t.auth.loginTitle}>
      <LoginForm notice={alasan ? (NOTICES[alasan] ?? null) : null} />
    </AuthShell>
  );
}
