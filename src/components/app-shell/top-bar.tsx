import type { ReactNode } from 'react';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { ThemeToggle } from './theme-toggle';

export function TopBar({ theme, badge }: { theme: Theme; badge?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-3 border-b bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="text-lg font-bold tracking-tight text-primary">{id.app.name}</span>
        {badge}
      </div>
      <ThemeToggle initial={theme} />
    </header>
  );
}
