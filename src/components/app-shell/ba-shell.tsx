import type { ReactNode } from 'react';
import { OutletChip } from '@/components/outlet/outlet-chip';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { BottomNav } from './bottom-nav';
import { TopBar } from './top-bar';

type Props = {
  theme: Theme;
  /** The outlet the BA works at today, or null until chosen. */
  outlet: { id: string; name: string } | null;
  children: ReactNode;
};

/** Beauty Advisor shell: one column, outlet chip on top, bottom navigation, built for one hand. */
export function BaShell({ theme, outlet, children }: Props) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        {id.common.skipToContent}
      </a>
      <TopBar theme={theme} badge={<OutletChip current={outlet} />} inboxHref="/ba/notifikasi" />
      <main id="main" className="flex-1 px-4 pt-4 pb-28">
        {children}
      </main>
      <BottomNav variant="ba" />
    </div>
  );
}
