'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActivePath, NAV_VARIANTS, type NavVariant } from './nav-config';

const ENTRY =
  'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150';

export function SideNav({ variant }: { variant: NavVariant }) {
  const { label, homeHref, items } = NAV_VARIANTS[variant];
  const pathname = usePathname();

  return (
    <nav aria-label={label} className="flex-1 overflow-y-auto px-3 pb-4">
      <ul className="grid gap-1">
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
                <Icon className="size-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
