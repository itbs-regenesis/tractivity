import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IdentityGate } from '@/components/ba/identity';
import { OfflineWarmup } from '@/components/ba/offline-warmup';
import { SyncBadge } from '@/components/sync/sync-badge';
import { id } from '@/lib/i18n/id';
import { idEvents as e } from '@/lib/i18n/id-events';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import { ScrollTop } from './scroll-top';
import { ShellMarker } from './shell-marker';
import { TopBar } from './top-bar';

/** DA shell: one column, sync indicator on top, bottom navigation, built for one hand and a tablet. */
export function BaShell({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <IdentityGate>
      <OfflineWarmup />
      <ShellMarker kind="ba" />
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col md:max-w-3xl">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
        >
          {id.common.skipToContent}
        </a>
        <TopBar
          theme={theme}
          badge={
            <>
              <SyncBadge />
              {/* the calendar is not a seventh tab: six already fill the bottom bar of a phone */}
              <Link
                href="/ba/kalender"
                aria-label={e.openCalendar}
                title={e.openCalendar}
                className="inline-flex size-12 items-center justify-center rounded-full text-foreground hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <CalendarDays className="size-5" aria-hidden="true" />
              </Link>
            </>
          }
        />
        <main id="main" className="flex-1 px-4 pt-4 pb-28">
          {children}
        </main>
        <ScrollTop />
        <BottomNav variant="ba" />
      </div>
    </IdentityGate>
  );
}
