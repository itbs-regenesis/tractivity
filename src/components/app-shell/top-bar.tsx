'use client';

import { UserRound } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BrandLockup } from '@/components/brand/brand-lockup';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import type { Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './theme-toggle';

type Props = {
  theme: Theme;
  /** Shown next to the wordmark: the BA's sync indicator. */
  badge?: ReactNode;
  /** When set, an account button is shown (the BA already has Akun in the bottom bar). */
  accountHref?: string;
};

const WIDE = 1024;
const MIN_SCROLL = 80;
const STEP = 8;

/**
 * The bar at the top. On a phone or tablet it slides away while scrolling down and comes back
 * when scrolling up, so a long list gets the whole screen. It also tells the stylesheet (html
 * data-topbar) so that headings and the filter row that stick below it can move up with it.
 * On a short screen it does not stick at all (see the min-height rule below).
 */
export function TopBar({ theme, badge, accountHref }: Props) {
  const [hidden, setHidden] = useState(false);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let frame = 0;
    const apply = (next: boolean) => {
      root.dataset.topbar = next ? 'hidden' : 'shown';
      setHidden(next);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        if (window.innerWidth >= WIDE) return apply(false);
        const delta = y - last;
        if (Math.abs(delta) < STEP) return;
        last = y;
        apply(y > MIN_SCROLL && delta > 0);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      delete root.dataset.topbar;
    };
  }, []);

  return (
    <header
      ref={header}
      onFocusCapture={() => {
        // a keyboard user must never tab into a bar that is out of sight
        if (hidden) {
          document.documentElement.dataset.topbar = 'shown';
          setHidden(false);
        }
      }}
      className={cn(
        'z-30 flex min-h-14 items-center justify-between gap-2 bg-background px-4 pt-[env(safe-area-inset-top)] transition-transform duration-300 ease-out [box-shadow:var(--bar-shadow-down)] [@media(min-height:700px)]:sticky [@media(min-height:700px)]:top-0',
        hidden && '-translate-y-full',
      )}
    >
      <BrandLockup size="md" />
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
