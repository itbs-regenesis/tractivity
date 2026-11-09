'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActivePath, NAV_VARIANTS, type NavVariant } from './nav-config';

// Pointer sized rows (38px) so the whole menu fits a 900px laptop screen, 44px when there is room.
const ENTRY =
  'group relative flex min-h-[2.375rem] items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors duration-150 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [@media(min-height:1000px)]:min-h-11';

export function SideNav({ variant }: { variant: NavVariant }) {
  const { label, homeHref, items } = NAV_VARIANTS[variant];
  const pathname = usePathname();

  return (
    <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      <ul className="grid gap-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActivePath(pathname, item, homeHref);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  ENTRY,
                  active
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-2 bottom-2 left-0 w-1 origin-center rounded-full bg-primary transition-transform duration-200 ease-out',
                    active ? 'scale-y-100' : 'scale-y-0',
                  )}
                />
                <Icon
                  className="size-5 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110"
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
