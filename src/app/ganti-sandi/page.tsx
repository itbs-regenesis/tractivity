import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.auth.changeTitle };

// Reachable while a temporary password is still in place, which every other page refuses.
export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <p className="text-2xl font-bold tracking-tight text-primary">{t.app.name}</p>
          <p className="text-sm text-muted-foreground">{t.app.tagline}</p>
        </div>
        <h1 className="text-xl font-semibold">{t.auth.changeTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {user.mustChangePassword ? t.auth.changeIntro : t.auth.changeIntroVoluntary}
        </p>
      </div>
      <ChangePasswordForm forced={user.mustChangePassword} />
    </main>
  );
}
