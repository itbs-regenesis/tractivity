'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';
import { nextTheme, type Theme } from '@/lib/theme';
import { applyTheme, syncThemeColor } from '@/lib/theme-client';

/** The icon shows the theme you will get, the label says what the button does. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const target = nextTheme(theme);
  const Icon = target === 'dark' ? Moon : Sun;

  useEffect(() => {
    syncThemeColor(initial);
  }, [initial]);

  function toggle() {
    setTheme(target);
    applyTheme(target);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={`${id.theme.label}: ${id.theme[theme]}`}
      title={target === 'dark' ? id.theme.toDark : id.theme.toLight}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Button>
  );
}
