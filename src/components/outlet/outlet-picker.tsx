'use client';

import { Check, Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ErrorState } from '@/components/states/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto } from '@/lib/api-schemas';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

type Props = {
  currentId: string | null;
  /** Called after the choice is saved. The default goes to the BA home. */
  onChosen?: () => void;
};

const RECENT_COUNT = 3;

/** Recent outlets first, then the rest A to Z (the server sorts A to Z). */
export function splitOutlets(outlets: OutletDto[]): { recent: OutletDto[]; others: OutletDto[] } {
  const recent = outlets
    .filter((o) => o.lastUsedAt !== null)
    .sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? ''))
    .slice(0, RECENT_COUNT);
  const recentIds = new Set(recent.map((o) => o.id));
  return { recent, others: outlets.filter((o) => !recentIds.has(o.id)) };
}

export function OutletPicker({ currentId, onChosen }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const loaded = useAsync(() => apiAll<OutletDto>('/outlets'), []);

  const { recent, others } = useMemo(() => {
    const all = loaded.data ?? [];
    const needle = search.trim().toLowerCase();
    const matches = needle
      ? all.filter((o) => `${o.name} ${o.city} ${o.code}`.toLowerCase().includes(needle))
      : all;
    return needle ? { recent: [], others: matches } : splitOutlets(matches);
  }, [loaded.data, search]);

  async function choose(outlet: OutletDto) {
    if (pending) return;
    setPending(outlet.id);
    setProblem(null);
    try {
      await api('PUT', '/me/outlet', { body: { outletId: outlet.id } });
      navigator.vibrate?.(30);
      router.refresh();
      if (onChosen) onChosen();
      else router.replace('/ba');
    } catch (e) {
      setProblem(describeError(e));
      setPending(null);
    }
  }

  if (loaded.status === 'error') {
    return <ErrorState title={t.outlet.loadFailed} onRetry={loaded.reload} />;
  }

  const row = (outlet: OutletDto) => {
    const isCurrent = outlet.id === currentId;
    return (
      <li key={outlet.id}>
        <button
          type="button"
          onClick={() => choose(outlet)}
          disabled={pending !== null}
          aria-current={isCurrent ? 'true' : undefined}
          className={cn(
            'flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-4 py-2 text-left transition-colors hover:bg-accent disabled:opacity-60',
            isCurrent && 'border-primary bg-secondary',
          )}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
            {isCurrent ? (
              <Check className="size-5" aria-hidden="true" />
            ) : (
              <Store className="size-5" aria-hidden="true" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{outlet.name}</span>
            <span className="block truncate text-sm text-muted-foreground">
              {outlet.city} · {outlet.code}
              {!outlet.stockInitialized && ` · ${t.outlet.notInitialized}`}
            </span>
          </span>
          {isCurrent && (
            <span className="shrink-0 text-xs font-medium text-primary">{t.outlet.current}</span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t.outlet.search}
        aria-label={t.outlet.search}
        autoComplete="off"
      />
      {problem && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {problem}
        </p>
      )}
      {loaded.status === 'loading' ? (
        <div
          className="grid grid-cols-1 gap-2"
          role="status"
          aria-busy="true"
          aria-label={t.common.loading}
        >
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : recent.length + others.length === 0 ? (
        <div className="rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="font-semibold">{t.outlet.empty}</p>
          <p className="text-sm text-muted-foreground">{t.outlet.emptyHint}</p>
        </div>
      ) : (
        <>
          {recent.length > 0 && (
            <section className="grid grid-cols-1 gap-2">
              <h2 className="text-sm font-semibold text-muted-foreground">{t.outlet.recent}</h2>
              <ul className="grid grid-cols-1 gap-2">{recent.map(row)}</ul>
            </section>
          )}
          {others.length > 0 && (
            <section className="grid grid-cols-1 gap-2">
              {recent.length > 0 && (
                <h2 className="text-sm font-semibold text-muted-foreground">{t.outlet.others}</h2>
              )}
              <ul className="grid grid-cols-1 gap-2">{others.map(row)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
