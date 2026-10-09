'use client';

import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
import { isActivePath, NAV_VARIANTS, type NavItem, type NavVariant } from './nav-config';

const ENTRY =
  'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-xs font-medium';

function BottomEntry({ item, homeHref }: { item: NavItem; homeHref: string }) {
  const pathname = usePathname();
  const Icon = item.icon;
  const active = isActivePath(pathname, item, homeHref);

  if (!item.available) {
    return (
      <li className="flex flex-1">
        <span aria-disabled="true" className={cn(ENTRY, 'text-muted-foreground')}>
          <Icon className="size-6 opacity-50" aria-hidden="true" />
          <span>{item.label}</span>
          <span className="sr-only">{id.common.soon}</span>
        </span>
      </li>
    );
  }

  return (
    <li className="flex flex-1">
      <Link
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={cn(ENTRY, active ? 'bg-secondary text-primary' : 'text-muted-foreground')}
      >
        <Icon className="size-6" aria-hidden="true" />
        <span>{item.label}</span>
      </Link>
    </li>
  );
}

type Props = {
  variant: NavVariant;
  className?: string;
};

export function BottomNav({ variant, className }: Props) {
  // Items hold icon components, so they are resolved here on the client by key.
  const { label, homeHref, primary: items, overflow } = NAV_VARIANTS[variant];
  const pathname = usePathname();
  const overflowActive = overflow.some((item) => isActivePath(pathname, item, homeHref));

  return (
    <nav
      aria-label={label}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] shadow-lg',
        className,
      )}
    >
      <ul className="mx-auto flex max-w-xl items-stretch gap-1 px-2 py-1">
        {items.map((item) => (
          <BottomEntry key={item.href} item={item} homeHref={homeHref} />
        ))}
        {overflow.length > 0 && (
          <li className="flex flex-1">
            <Sheet>
              <SheetTrigger
                className={cn(
                  ENTRY,
                  overflowActive ? 'bg-secondary text-primary' : 'text-muted-foreground',
                )}
              >
                <Ellipsis className="size-6" aria-hidden="true" />
                <span>{id.nav.spv.more}</span>
              </SheetTrigger>
              <SheetContent side="bottom">
                <SheetHeader>
                  <SheetTitle>{id.nav.spv.more}</SheetTitle>
                  <SheetDescription className="sr-only">{label}</SheetDescription>
                </SheetHeader>
                <ul className="grid gap-1 px-2 pb-4">
                  {overflow.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        {item.available ? (
                          <Link
                            href={item.href}
                            className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-base hover:bg-accent"
                          >
                            <Icon className="size-5" aria-hidden="true" />
                            {item.label}
                          </Link>
                        ) : (
                          <span
                            aria-disabled="true"
                            className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-base text-muted-foreground"
                          >
                            <Icon className="size-5 opacity-50" aria-hidden="true" />
                            {item.label}
                            <span className="ml-auto text-xs">{id.common.soon}</span>
                          </span>
                        )}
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
