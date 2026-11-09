'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import { nextTheme, type Theme } from '@/lib/theme';
import { applyTheme, syncThemeColor } from '@/lib/theme-client';
import { cn } from '@/lib/utils';

/**
 * Light or dark. Two looks:
 *  - "icon" (the top bar of a phone, the sign in page): one round button that shows the theme you
 *    will get;
 *  - "switch" (under the logo of the dashboard sidebar): a labelled switch whose thumb slides, with
 *    the sun or the moon on it.
 * The change is instant and smooth (components/app-shell/../lib/theme-client) and is remembered.
 */
export function ThemeToggle({
  initial,
  variant = 'icon',
  className,
}: {
  initial: Theme;
  variant?: 'icon' | 'switch';
  className?: string;
}) {
  const [theme, setTheme] = useState<Theme>(initial);
  const target = nextTheme(theme);
  const dark = theme === 'dark';

  useEffect(() => {
    syncThemeColor(initial);
  }, [initial]);

  function toggle() {
    setTheme(target);
    applyTheme(target);
  }

  if (variant === 'switch') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label={id.theme.switchLabel}
        onClick={toggle}
        className={cn(
          'group flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 text-sm font-bold text-foreground transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
          className,
        )}
      >
        <span className="flex items-center gap-2.5">
          {dark ? (
            <Moon className="size-5 text-primary-text" aria-hidden="true" />
          ) : (
            <Sun className="size-5 text-primary-text" aria-hidden="true" />
          )}
          {id.theme.switchLabel}
        </span>
        <span
          aria-hidden="true"
          className="relative h-7 w-12 shrink-0 rounded-full bg-muted clay-inset transition-colors duration-200 group-aria-checked:bg-secondary"
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground clay-flat transition-transform duration-200 ease-out',
              dark && 'translate-x-5',
            )}
          >
            {dark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
          </span>
        </span>
      </button>
    );
  }

  const Icon = target === 'dark' ? Moon : Sun;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      className={className}
      aria-label={`${id.theme.label}: ${id.theme[theme]}`}
      title={target === 'dark' ? id.theme.toDark : id.theme.toLight}
    >
      <Icon
        className="size-5 transition-transform duration-300 group-active:rotate-12"
        aria-hidden="true"
      />
    </Button>
  );
}
