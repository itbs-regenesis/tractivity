'use client';

import { BookOpen, CornerDownLeft, Moon, Search, Sun } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { id } from '@/lib/i18n/id';
import { idHelp } from '@/lib/i18n/id-help';
import { nextTheme, parseTheme } from '@/lib/theme';
import { applyTheme } from '@/lib/theme-client';
import { cn } from '@/lib/utils';
import { NAV_VARIANTS, type NavVariant } from './nav-config';

type Command = {
  key: string;
  label: string;
  group: string;
  icon: typeof Search;
  run: () => void;
};

/** Pages whose name starts with what was typed come first, then those that contain it. */
function rank(label: string, query: string): number {
  const text = label.toLowerCase();
  if (text.startsWith(query)) return 0;
  if (text.split(' ').some((word) => word.startsWith(query))) return 1;
  return text.includes(query) ? 2 : -1;
}

/**
 * Go to any page, or switch the theme, from the keyboard (D116). Ctrl+K (Cmd+K on a Mac) opens it
 * from anywhere in the dashboard; the button in the sidebar opens it with a pointer. It is only a
 * faster way to what the menu already offers: nothing here changes data. It is a dialog with a
 * combobox (the search box) over a listbox, so a screen reader hears the same thing a sighted
 * person sees.
 */
export function CommandMenu({ variant }: { variant: Exclude<NavVariant, 'ba'> }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const router = useRouter();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const { items } = NAV_VARIANTS[variant];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const commands = useMemo<Command[]>(
    () => [
      ...items.map((item) => ({
        key: item.href,
        label: item.label,
        group: id.commands.pages,
        icon: item.icon,
        run: () => router.push(item.href),
      })),
      {
        key: '/dasbor/bantuan',
        label: idHelp.title,
        group: id.commands.pages,
        icon: BookOpen,
        run: () => router.push('/dasbor/bantuan'),
      },
      {
        key: 'theme',
        label: id.commands.toggleTheme,
        group: id.commands.actions,
        icon: Sun,
        run: () => {
          const current = parseTheme(document.documentElement.dataset.theme);
          applyTheme(nextTheme(current));
        },
      },
    ],
    [items, router],
  );

  const results = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return commands;
    return commands
      .map((command) => ({ command, score: rank(command.label, text) }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => a.score - b.score)
      .map((entry) => entry.command);
  }, [commands, query]);

  // a new search starts at the first result; opening starts with an empty box
  // biome-ignore lint/correctness/useExhaustiveDependencies: the query is the trigger
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  // the chosen row stays in view while the arrow keys walk a long list
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the chosen row matters
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    setOpen(false);
    command.run();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((value) => (results.length === 0 ? 0 : (value + 1) % results.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((value) =>
        results.length === 0 ? 0 : (value - 1 + results.length) % results.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(results[active]);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="group flex min-h-11 w-full items-center gap-2.5 rounded-2xl border border-input bg-background px-3 text-sm font-bold text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate text-left">{id.commands.open}</span>
        <kbd className="rounded-md border bg-card px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
          {id.commands.shortcut}
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[16%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <DialogTitle className="sr-only">{id.commands.title}</DialogTitle>
          <DialogDescription className="sr-only">{id.commands.hint}</DialogDescription>
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
              aria-label={id.commands.title}
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={id.commands.placeholder}
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={id.commands.title}
            className="max-h-[min(22rem,50dvh)] overflow-y-auto p-2"
          >
            {results.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                {id.commands.empty}
              </p>
            ) : (
              results.map((command, index) => {
                const Icon = command.key === 'theme' ? (isDark() ? Sun : Moon) : command.icon;
                const showGroup = index === 0 || results[index - 1]?.group !== command.group;
                return (
                  <div key={command.key}>
                    {showGroup ? (
                      <p className="px-3 pt-2 pb-1 text-xs font-bold text-muted-foreground">
                        {command.group}
                      </p>
                    ) : null}
                    {/* biome-ignore lint/a11y/useKeyWithClickEvents: the search box owns the keyboard (aria-activedescendant) */}
                    <div
                      id={`${listId}-${index}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={index === active}
                      data-active={index === active}
                      onMouseMove={() => setActive(index)}
                      onClick={() => run(command)}
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors duration-100',
                        index === active
                          ? 'bg-secondary text-secondary-foreground'
                          : 'text-foreground',
                      )}
                    >
                      <Icon className="size-5 shrink-0 text-primary-text" aria-hidden="true" />
                      <span className="flex-1 truncate">{command.label}</span>
                      {index === active ? (
                        <CornerDownLeft
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">{id.commands.hint}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

const isDark = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
