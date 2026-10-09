'use client';

import { Search } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

/** Search box whose value is reported 300 ms after the last keystroke. */
export function SearchBox({
  placeholder,
  onSearch,
}: {
  placeholder: string;
  onSearch: (value: string) => void;
}) {
  const [value, setValue] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => onSearch(value.trim()), 300);
    return () => clearTimeout(timer);
  }, [value, onSearch]);
  return (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="pl-9"
        autoComplete="off"
      />
    </div>
  );
}

/** A label, a control and an optional hint or error, wired together for screen readers. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': boolean;
  }) => ReactNode;
}) {
  const fieldId = useId();
  const noteId = `${fieldId}-note`;
  const note = error ?? hint;
  return (
    <div className="grid gap-2">
      <Label htmlFor={fieldId}>{label}</Label>
      {children({
        id: fieldId,
        'aria-describedby': note ? noteId : undefined,
        'aria-invalid': Boolean(error),
      })}
      {note && (
        <p id={noteId} className={cn('text-sm', error ? 'text-danger' : 'text-muted-foreground')}>
          {note}
        </p>
      )}
    </div>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        active ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
      )}
    >
      {active ? t.master.active : t.master.inactive}
    </span>
  );
}

/** Loading skeleton, error with retry, empty message, or the content: no spinner only screens. */
export function ListShell({
  status,
  onRetry,
  isEmpty,
  searching,
  children,
}: {
  status: 'loading' | 'ready' | 'error';
  onRetry: () => void;
  isEmpty: boolean;
  searching: boolean;
  children: ReactNode;
}) {
  if (status === 'error') return <ErrorState title={t.master.loadFailed} onRetry={onRetry} />;
  if (status === 'loading') {
    return (
      <div className="grid gap-2" role="status" aria-busy="true" aria-label={t.common.loading}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
    );
  }
  if (isEmpty) {
    return (
      <div className="rounded-xl border border-dashed px-4 py-12 text-center text-muted-foreground">
        {searching ? t.master.emptySearch : t.master.empty}
      </div>
    );
  }
  return <>{children}</>;
}

export function LoadMore({
  hasMore,
  loading,
  onClick,
}: {
  hasMore: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  if (!hasMore) return null;
  return (
    <div className="flex justify-center pt-2">
      <Button type="button" variant="outline" onClick={onClick} disabled={loading}>
        {loading ? t.common.loading : t.master.loadMore}
      </Button>
    </div>
  );
}

export const TEXTAREA_CLASS =
  'min-h-40 w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30';

/** Sheet content classes for the edit forms: full width on phones, a side panel on desktop. */
export const FORM_SHEET = 'w-full overflow-y-auto sm:max-w-md';
