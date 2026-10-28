import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser, homeFor, setupStepFor } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.auth.loginTitle };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(setupStepFor(user) ?? homeFor(user.role));

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <p className="text-2xl font-bold tracking-tight text-primary">{t.app.name}</p>
          <p className="text-sm text-muted-foreground">{t.app.tagline}</p>
        </div>
        <h1 className="text-xl font-semibold">{t.auth.loginTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.auth.loginHint}</p>
      </div>
      <LoginForm />
    </main>
  );
}
