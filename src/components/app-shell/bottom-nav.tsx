'use client';

import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { id } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';
import { isActivePath, NAV_VARIANTS, type NavVariant } from './nav-config';

const ENTRY =
  'relative z-10 flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[clamp(0.7rem,3.6vw,0.8125rem)] leading-tight font-medium whitespace-nowrap transition-colors duration-200';

type Props = {
  variant: NavVariant;
  className?: string;
};

export function BottomNav({ variant, className }: Props) {
  // Items hold icon components, so they are resolved here on the client by key.
  const { label, homeHref, primary: items, overflow } = NAV_VARIANTS[variant];
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  // The "Lainnya" sheet closes whenever the route changes: a chosen item, the browser back button,
  // or anything else that moves the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is the trigger, not a value used inside
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const activeIndex = items.findIndex((item) => isActivePath(pathname, item, homeHref));
  const overflowActive = overflow.some((item) => isActivePath(pathname, item, homeHref));
  const slots = items.length + (overflow.length > 0 ? 1 : 0);
  const indicator = activeIndex >= 0 ? activeIndex : overflowActive ? items.length : -1;

  return (
    <nav
      aria-label={label}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 rounded-t-[var(--radius-card)] bg-card pb-[env(safe-area-inset-bottom)] [box-shadow:var(--bar-shadow-up)]',
        className,
      )}
    >
      <ul className="relative mx-auto flex max-w-xl items-stretch px-2 py-1.5">
        {/* One pill slides between the entries; only transform and opacity change */}
        <li aria-hidden="true" className="pointer-events-none absolute inset-y-1.5 left-2 right-2">
          <span
            className="block h-full rounded-2xl bg-secondary transition-[transform,opacity] duration-300 ease-out [box-shadow:var(--clay-inset)]"
            style={{
              width: `${100 / slots}%`,
              transform: `translateX(${Math.max(indicator, 0) * 100}%)`,
              opacity: indicator >= 0 ? 1 : 0,
            }}
          />
        </li>
        {items.map((item, index) => {
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={index === activeIndex ? 'page' : undefined}
                className={cn(
                  ENTRY,
                  index === activeIndex ? 'text-primary-text' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-6" aria-hidden="true" />
                <span>{item.short ?? item.label}</span>
              </Link>
            </li>
          );
        })}
        {overflow.length > 0 && (
          <li className="flex flex-1">
            <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
              <SheetTrigger
                className={cn(
                  ENTRY,
                  overflowActive ? 'text-primary-text' : 'text-muted-foreground',
                )}
              >
                <Ellipsis className="size-6" aria-hidden="true" />
                <span>{id.nav.dash.more}</span>
              </SheetTrigger>
              <SheetContent side="bottom">
                <SheetHeader>
                  <SheetTitle>{id.nav.dash.more}</SheetTitle>
                  <SheetDescription className="sr-only">{label}</SheetDescription>
                </SheetHeader>
                <ul className="grid gap-1 px-2 pb-4">
                  {overflow.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMoreOpen(false)}
                          aria-current={isActivePath(pathname, item, homeHref) ? 'page' : undefined}
                          className="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base transition-colors duration-150 hover:bg-secondary aria-[current=page]:bg-secondary aria-[current=page]:text-primary-text"
                        >
                          <Icon className="size-5" aria-hidden="true" />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </SheetContent>
            </Sheet>
          </li>
        )}
      </ul>
    </nav>
  );
}
