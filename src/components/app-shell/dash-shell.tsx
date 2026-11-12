import type { ReactNode } from 'react';
import { BrandLockup } from '@/components/brand/brand-lockup';
import { PrintHeader } from '@/components/dash/print-header';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import { CommandMenu } from './command-menu';
import { LiveClock } from './live-clock';
import type { NavVariant } from './nav-config';
import { ScrollTop } from './scroll-top';
import { ShellMarker } from './shell-marker';
import { SideNav } from './side-nav';
import { ThemeToggle } from './theme-toggle';
import { TopBar } from './top-bar';

/**
 * Manager and SPV shell. On a laptop there is no top bar at all (D112): the sidebar carries the
 * logo, the light/dark switch right under it, the menu (which has "Akun") and who is signed in.
 * On a phone or tablet the top bar holds the logo and the theme button only, and the bottom
 * navigation holds the menu, with an overflow sheet.
 */
export function DashShell({
  theme,
  variant,
  person,
  children,
}: {
  theme: Theme;
  variant: Exclude<NavVariant, 'ba'>;
  person: { name: string; role: 'SUPERADMIN' | 'MANAGER' | 'SPV' };
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <ShellMarker kind="dash" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        {id.common.skipToContent}
      </a>

      <aside
        data-no-print
        className="sticky top-0 hidden h-dvh flex-col border-r bg-card lg:flex print:hidden"
      >
        <div className="grid gap-2.5 px-4 pt-5 pb-3">
          <BrandLockup size="md" subtitle className="px-1" />
          <ThemeToggle initial={theme} variant="switch" />
          <CommandMenu variant={variant} />
        </div>
        <SideNav variant={variant} />
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground" title={person.name}>
              {person.name}
            </p>
            <p className="text-xs text-muted-foreground">{id.account.role[person.role]}</p>
          </div>
          <LiveClock className="shrink-0 border-l pl-3 text-right" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="lg:hidden print:hidden" data-no-print>
          <TopBar theme={theme} />
        </div>
        <main id="main" className="dash-dense flex-1 p-4 pb-28 lg:p-8">
          <PrintHeader person={`${person.name} (${id.account.role[person.role]})`} />
          {children}
        </main>
      </div>

      <ScrollTop />
      <BottomNav variant={variant} className="lg:hidden print:hidden" />
    </div>
  );
}
