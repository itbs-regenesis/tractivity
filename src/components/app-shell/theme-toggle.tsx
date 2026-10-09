'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useState, useTransition } from 'react';
import { setThemeAction } from '@/app/actions/theme';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import { nextTheme, type Theme } from '@/lib/theme';

const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const [, startTransition] = useTransition();
  const Icon = ICONS[theme];

  function cycle() {
    const next = nextTheme(theme);
    setTheme(next);
    // Apply immediately; the cookie only matters for the next page load.
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    startTransition(() => {
      setThemeAction(next).catch(() => {
        // Offline or blocked: the choice still applies to this page view.
      });
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={cycle}
      aria-label={`${id.theme.label}: ${id.theme[theme]}`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Button>
  );
}
