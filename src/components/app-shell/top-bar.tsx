import { UserRound } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { ThemeToggle } from './theme-toggle';

type Props = {
  theme: Theme;
  /** Shown next to (on phones, instead of) the wordmark: the BA's outlet chip. */
  badge?: ReactNode;
  /** When set, an account button is shown (the BA already has Akun in the bottom bar). */
  accountHref?: string;
  /** When set, a bell with the unread count links to the notification inbox. */
  inboxHref?: string;
};

export function TopBar({ theme, badge, accountHref, inboxHref }: Props) {
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`text-lg font-bold tracking-tight text-primary ${badge ? 'hidden sm:inline' : ''}`}
        >
          {id.app.name}
        </span>
        {badge}
      </div>
      <div className="flex items-center">
        {inboxHref && <NotificationBell href={inboxHref} />}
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
