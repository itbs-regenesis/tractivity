'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import {
  isActivePath,
  NAV_GROUP_LABEL,
  NAV_VARIANTS,
  type NavGroup,
  type NavItem,
  type NavVariant,
} from './nav-config';

// Pointer sized rows (38px) so the whole menu fits a 900px laptop screen, 44px when there is room.
const ENTRY =
  'group relative flex min-h-[2.375rem] items-center gap-3 rounded-xl px-3 text-sm font-bold transition-[background-color,color,transform] duration-200 ease-out outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [@media(min-height:1000px)]:min-h-11';

type Section = { group: NavGroup | null; items: NavItem[] };

/** Consecutive entries of one group become one section with a small heading. */
function sectionsOf(items: readonly NavItem[]): Section[] {
  const sections: Section[] = [];
  for (const item of items) {
    const group = item.group ?? null;
    const last = sections.at(-1);
    if (last && last.group === group) last.items.push(item);
    else sections.push({ group, items: [item] });
  }
  return sections;
}

export function SideNav({ variant }: { variant: NavVariant }) {
  const { label, homeHref, items } = NAV_VARIANTS[variant];
  const pathname = usePathname();

  return (
    <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      <div className="grid gap-3">
        {sectionsOf(items).map((section) => (
          <div key={section.group ?? 'account'} className="grid gap-0.5">
            {section.group ? (
              <p className="px-3 pt-1 text-[0.6875rem] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                {NAV_GROUP_LABEL[section.group]}
              </p>
            ) : null}
            <ul className="grid gap-0.5">
              {section.items.map((item) => {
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
          </div>
        ))}
      </div>
    </nav>
  );
}
