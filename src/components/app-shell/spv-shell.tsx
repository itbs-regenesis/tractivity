import type { ReactNode } from 'react';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import { SPV_BOTTOM_COUNT, SPV_NAV } from './nav-config';
import { SideNav } from './side-nav';
import { ThemeToggle } from './theme-toggle';
import { TopBar } from './top-bar';

/** Supervisor shell: sidebar on wide screens, bottom navigation with an overflow sheet on phones. */
export function SpvShell({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        {id.common.skipToContent}
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card lg:flex">
        <div className="px-6 py-5 text-lg font-bold tracking-tight text-primary">{id.app.name}</div>
        <SideNav label={id.nav.spv.label} items={SPV_NAV} homeHref="/spv" />
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="lg:hidden">
          <TopBar theme={theme} />
        </div>
        <div className="hidden justify-end border-b px-6 py-2 lg:flex">
          <ThemeToggle initial={theme} />
        </div>
        <main id="main" className="flex-1 p-4 pb-28 lg:p-8">
          {children}
        </main>
      </div>

      <BottomNav
        label={id.nav.spv.label}
        items={SPV_NAV.slice(0, SPV_BOTTOM_COUNT)}
        overflow={SPV_NAV.slice(SPV_BOTTOM_COUNT)}
        homeHref="/spv"
        className="lg:hidden"
      />
    </div>
  );
}
