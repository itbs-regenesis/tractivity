'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import { nextTheme, type Theme } from '@/lib/theme';
import { applyTheme, syncThemeColor, watchSystemTheme } from '@/lib/theme-client';

const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const current = useRef(theme);
  current.current = theme;
  const Icon = ICONS[theme];

  useEffect(() => {
    syncThemeColor(current.current);
    return watchSystemTheme(() => current.current);
  }, []);

  function cycle() {
    const next = nextTheme(theme);
    setTheme(next);
    applyTheme(next);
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
