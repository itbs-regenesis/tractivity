import { UserRound } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import type { NavVariant } from './nav-config';
import { ShellMarker } from './shell-marker';
import { SideNav } from './side-nav';
import { ThemeToggle } from './theme-toggle';
import { TopBar } from './top-bar';

/** Manager and SPV shell: sidebar on wide screens, bottom navigation with an overflow sheet below. */
export function DashShell({
  theme,
  variant,
  children,
}: {
  theme: Theme;
  variant: Exclude<NavVariant, 'ba'>;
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

      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card lg:flex print:hidden">
        <div className="grid gap-0.5 px-6 py-5">
          <span className="text-lg font-bold tracking-tight text-primary">{id.app.name}</span>
          <span className="text-xs text-muted-foreground">{id.app.tagline}</span>
        </div>
        <SideNav variant={variant} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="lg:hidden print:hidden">
          <TopBar theme={theme} accountHref="/dasbor/akun" />
        </div>
        <div className="hidden justify-end border-b px-6 py-2 lg:flex print:hidden">
          <div className="flex items-center">
            <Button asChild variant="ghost" size="icon">
              <Link href="/dasbor/akun" aria-label={id.account.title}>
                <UserRound className="size-5" aria-hidden="true" />
              </Link>
            </Button>
            <ThemeToggle initial={theme} />
          </div>
        </div>
        <main id="main" className="dash-dense flex-1 p-4 pb-28 lg:p-8">
          {children}
        </main>
      </div>

      <BottomNav variant={variant} className="lg:hidden print:hidden" />
    </div>
  );
}
