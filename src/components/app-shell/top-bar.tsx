import { UserRound } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { ThemeToggle } from './theme-toggle';

type Props = {
  theme: Theme;
  /** Shown next to the wordmark: the BA's sync indicator. */
  badge?: ReactNode;
  /** When set, an account button is shown (the BA already has Akun in the bottom bar). */
  accountHref?: string;
};

export function TopBar({ theme, badge, accountHref }: Props) {
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 bg-background px-4 pt-[env(safe-area-inset-top)] [box-shadow:var(--bar-shadow-down)]">
      <span className="text-lg font-bold tracking-tight text-primary">{id.app.name}</span>
      <div className="flex items-center gap-1">
        {badge}
        {accountHref && (
          <Button asChild variant="ghost" size="icon">
            <Link href={accountHref} aria-label={id.account.title}>
              <UserRound className="size-5" aria-hidden="true" />
            </Link>
          </Button>
        )}
        <ThemeToggle initial={theme} />
      </div>
    </header>
  );
}
