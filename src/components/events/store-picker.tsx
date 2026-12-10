'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { EventOptionsDto } from '@/lib/api-schemas-events';
import { fill } from '@/lib/i18n/fill';
import { idEvents as e } from '@/lib/i18n/id-events';
import { useDebouncedValue } from '@/lib/use-debounced';

type Store = EventOptionsDto['outlets'][number];

/** The stores of an event, ticked one by one or all shown at once. */
export function StorePicker({
  stores,
  picked,
  onChange,
}: {
  stores: Store[];
  picked: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('');
  const query = useDebouncedValue(search.trim().toLowerCase(), 150);
  const regions = useMemo(() => [...new Set(stores.map((s) => s.regionName))].sort(), [stores]);
  const shown = stores.filter(
    (s) =>
      (!region || s.regionName === region) &&
      (!query || `${s.name} ${s.city}`.toLowerCase().includes(query)),
  );

  const toggle = (id: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(id);
    else next.delete(id);
    onChange(next);
  };

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {e.search}
          <Input
            type="search"
            value={search}
            onChange={(ev) => setSearch(ev.target.value)}
            // inside the event form, Enter must not save the event
            onKeyDown={(ev) => ev.key === 'Enter' && ev.preventDefault()}
            placeholder={e.searchHint}
          />
        </label>
        {regions.length > 1 ? (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {e.region}
            <NativeSelect value={region} onChange={(ev) => setRegion(ev.target.value)}>
              <option value="">{e.allRegions}</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="mr-auto text-sm font-medium">
          {fill(e.picked, { n: picked.size })}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-12"
          disabled={shown.length === 0}
          onClick={() => onChange(new Set([...picked, ...shown.map((s) => s.id)]))}
        >
          {e.pickShown}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-12"
          disabled={picked.size === 0}
          onClick={() => onChange(new Set())}
        >
          {e.clear}
        </Button>
      </div>
      <ul className="grid max-h-[40dvh] gap-1 overflow-y-auto rounded-2xl bg-muted/40 p-2 sm:grid-cols-2">
        {shown.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[var(--primary)]"
                checked={picked.has(s.id)}
                onChange={(ev) => toggle(s.id, ev.target.checked)}
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">{s.name}</span>
                <span className="text-xs text-muted-foreground">
                  {s.city} · {s.regionName}
                </span>
              </span>
            </label>
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="p-2 text-sm text-muted-foreground">{e.noStores}</li>
        ) : null}
      </ul>
    </div>
  );
}
