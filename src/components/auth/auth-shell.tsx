import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/app-shell/theme-toggle';
import { BrandLockup } from '@/components/brand/brand-lockup';
import type { Theme } from '@/lib/theme';

/**
 * The frame of the pages before sign in (login, new password, two factor setup): the logo and the
 * product name level with each other in the middle, the subtitle small and grey under them, then
 * one card with the page title and, at most, one short grey line. Everything else stays out.
 */
export function AuthShell({
  theme,
  title,
  hint,
  children,
}: {
  theme: Theme;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-7 px-5 py-10">
      <div className="absolute top-3 right-3">
        <ThemeToggle initial={theme} />
      </div>
      <BrandLockup size="lg" subtitle align="center" />
      <section className="rise-list grid gap-5 rounded-[var(--radius-card)] bg-card p-6 clay">
        <header className="grid gap-1">
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
          {hint ? <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
        </header>
        {children}
      </section>
    </main>
  );
}
