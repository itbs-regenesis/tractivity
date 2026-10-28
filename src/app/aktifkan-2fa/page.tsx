import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TwoFactorSetup } from '@/components/auth/two-factor-setup';
import { id as t } from '@/lib/i18n/id';
import { getCurrentUser, homeFor } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.twoFactor.title };

// Manager and SPV must switch on two factor before anything else. Reachable only until they have.
export default async function EnableTwoFactorPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.mustChangePassword) redirect('/ganti-sandi');
  if (!user.needsTotpSetup) redirect(homeFor(user.role));

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <p className="text-2xl font-bold tracking-tight text-primary">{t.app.name}</p>
          <p className="text-sm text-muted-foreground">{t.app.tagline}</p>
        </div>
        <h1 className="text-xl font-semibold">{t.twoFactor.title}</h1>
        <p className="text-sm text-muted-foreground">{t.twoFactor.intro}</p>
      </div>
      <TwoFactorSetup username={user.username} />
    </main>
  );
}
