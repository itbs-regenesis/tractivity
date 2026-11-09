'use client';

import { Check, ChevronDown, Search } from 'lucide-react';
import {
  Children,
  isValidElement,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { id as t } from '@/lib/i18n/id';
import { useNarrow } from '@/lib/use-media';
import { cn } from '@/lib/utils';

export type DropdownOption = { value: string; label: string; disabled?: boolean };

/** The text of a node, for the label of an <option> that was written with children. */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** Reads <option> children so a screen can keep writing a select the way it always did. */
function optionsFrom(children: ReactNode): DropdownOption[] {
  const found: DropdownOption[] = [];
  const visit = (nodes: ReactNode) => {
    for (const child of Children.toArray(nodes)) {
      if (
        !isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(
          child,
        )
      )
        continue;
      if (child.type === 'option') {
        const label = textOf(child.props.children);
        found.push({
          value: child.props.value === undefined ? label : String(child.props.value),
          label,
          ...(child.props.disabled ? { disabled: true } : {}),
        });
      } else if (child.props.children) visit(child.props.children);
    }
  };
  visit(children);
  return found;
}

/** Lower case without accents, so "ja" finds "Jakarta" and "bali" finds "BALI". */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Lists longer than this get a search box. */
const SEARCH_FROM = 8;

type ListProps = {
  options: DropdownOption[];
  value: string;
  searchable: boolean;
  label: string;
  onPick: (value: string) => void;
};

/**
 * The list inside the popover or the sheet: an optional search box, then the options. Arrow keys
 * move, Enter picks, typing jumps (or searches), Escape is left to the popover. Focus stays in the
 * search box or on the list and the active option is announced with aria-activedescendant.
 */
function OptionList({ options, value, searchable, label, onPick }: ListProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q === '' ? options : options.filter((o) => fold(o.label).includes(q));
  }, [options, query]);
  const start = Math.max(
    0,
    shown.findIndex((o) => o.value === value && !o.disabled),
  );
  const [active, setActive] = useState(start);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  // a new search starts at the first match
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the text of the search resets it
  useEffect(() => setActive(0), [query]);

  // keep the active option in view while the arrows move
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // open with focus where typing or the arrows work
  useEffect(() => {
    const target = wrap.current?.querySelector<HTMLElement>('input') ?? wrap.current;
    target?.focus({ preventScroll: true });
  }, []);

  const step = useCallback(
    (from: number, direction: 1 | -1) => {
      for (let i = from + direction; i >= 0 && i < shown.length; i += direction) {
        if (!shown[i]?.disabled) return i;
      }
      return from;
    },
    [shown],
  );

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((a) => step(a, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((a) => step(a, -1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(step(-1, 1));
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(step(shown.length, -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = shown[active];
      if (option && !option.disabled) onPick(option.value);
    } else if (!searchable && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      // typeahead on a short list: the letters typed in a row jump to the first option that starts with them
      const now = Date.now();
      const text = (now - typed.current.at > 700 ? '' : typed.current.text) + fold(event.key);
      typed.current = { text, at: now };
      const hit = shown.findIndex((o) => !o.disabled && fold(o.label).startsWith(text));
      if (hit >= 0) setActive(hit);
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys of a listbox are handled on its container
    <div ref={wrap} tabIndex={-1} onKeyDown={onKeyDown} className="grid gap-1 outline-none">
      {searchable ? (
        <div className="relative px-1 pt-1 pb-0.5">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.common.searchOptions}
            aria-label={t.common.searchOptions}
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
            autoComplete="off"
            className="h-11 w-full rounded-xl border border-input bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
          />
        </div>
      ) : null}
      <div
        ref={list}
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-label={label}
        aria-activedescendant={!searchable && shown[active] ? `${listId}-${active}` : undefined}
        className="max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain p-1"
      >
        {shown.length === 0 ? (
          <div className="px-3 py-6 text-center text-sm text-muted-foreground">
            {t.common.noOptions}
          </div>
        ) : null}
        {shown.map((option, index) => {
          const selected = option.value === value;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: options are driven by the listbox keys (aria-activedescendant); the click is the pointer path
            <div
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={selected}
              aria-disabled={option.disabled || undefined}
              data-index={index}
              data-active={index === active || undefined}
              onPointerMove={() => !option.disabled && setActive(index)}
              onClick={() => !option.disabled && onPick(option.value)}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-100 select-none sm:min-h-10',
                'data-[active]:bg-accent data-[active]:text-accent-foreground',
                selected &&
                  'bg-secondary font-bold text-secondary-foreground data-[active]:bg-secondary',
                option.disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              <span className="min-w-0 break-words">{option.label}</span>
              {selected ? (
                <Check className="size-4 shrink-0 text-primary-text" aria-hidden="true" />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type DropdownProps = {
  value: string;
  /** The new way: the value itself. */
  onValueChange?: (value: string) => void;
  /** The way a native select was used, so existing screens keep working: e.target.value. */
  onChange?: (event: { target: { value: string } }) => void;
  options?: DropdownOption[];
  /** <option> elements, read like a native select. */
  children?: ReactNode;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  /** true, false, or "auto" (the default): a search box from eight options up. */
  searchable?: boolean | 'auto';
};

/**
 * The dropdown of the whole app (D108): a button that opens a list, in place of the browser's own
 * select. Smooth in and out, a check on the chosen option, a search box for long lists (the 73
 * shops), keyboard and screen reader support as a combobox with a listbox. On a phone it opens as a
 * sheet from the bottom, with rows a thumb can hit, instead of a small popover.
 */
export function Dropdown({
  value,
  onValueChange,
  onChange,
  options: given,
  children,
  id,
  name,
  placeholder,
  disabled,
  required,
  className,
  searchable = 'auto',
  ...aria
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const narrow = useNarrow();
  const options = useMemo(() => given ?? optionsFrom(children), [given, children]);
  const selected = options.find((o) => o.value === value);
  const canSearch = searchable === 'auto' ? options.length >= SEARCH_FROM : searchable;
  const label = aria['aria-label'] ?? placeholder ?? t.common.choose;

  const pick = (next: string) => {
    setOpen(false);
    if (next !== value) {
      onValueChange?.(next);
      onChange?.({ target: { value: next } });
    }
  };

  const trigger = (
    <button
      type="button"
      id={id}
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-required={required || undefined}
      data-slot="select-trigger"
      data-placeholder={selected ? undefined : ''}
      disabled={disabled}
      onClick={narrow ? () => setOpen((o) => !o) : undefined}
      className={cn(
        'group flex h-12 w-full min-w-0 items-center justify-between gap-2 clay-inset rounded-2xl border border-input bg-card px-4 text-left text-base outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-[invalid=true]:border-destructive md:text-sm',
        'data-[placeholder]:text-muted-foreground aria-expanded:border-ring aria-expanded:ring-[3px] aria-expanded:ring-ring/30',
        className,
      )}
      {...aria}
    >
      <span className="min-w-0 flex-1 truncate">
        {selected?.label ?? placeholder ?? t.common.choose}
      </span>
      <ChevronDown
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-aria-expanded:rotate-180"
        aria-hidden="true"
      />
    </button>
  );

  const list = (
    <OptionList
      options={options}
      value={value}
      searchable={canSearch}
      label={label}
      onPick={pick}
    />
  );

  return (
    <>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {narrow ? (
        <>
          {trigger}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent side="bottom" className="max-h-[85dvh]">
              <SheetHeader>
                <SheetTitle>{label}</SheetTitle>
                <SheetDescription className="sr-only">{label}</SheetDescription>
              </SheetHeader>
              <div className="px-3 pb-5">{list}</div>
            </SheetContent>
          </Sheet>
        </>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className="w-[max(var(--radix-popover-trigger-width),14rem)] max-w-[min(26rem,calc(100vw-1.5rem))] p-1.5"
          >
            {list}
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
