import type { ReactNode } from 'react';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import { BA_NAV } from './nav-config';
import { TopBar } from './top-bar';

/** Beauty Advisor shell: one column, bottom navigation, built for one handed use. */
export function BaShell({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        {id.common.skipToContent}
      </a>
      <TopBar theme={theme} />
      <main id="main" className="flex-1 px-4 pt-4 pb-28">
        {children}
      </main>
      <BottomNav label={id.nav.ba.label} items={BA_NAV} homeHref="/ba" />
    </div>
  );
}
