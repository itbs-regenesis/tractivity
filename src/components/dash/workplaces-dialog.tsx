'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, WorkplacesDto } from '@/lib/api-schemas';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useDebouncedValue } from '@/lib/use-debounced';
import { FormDialog } from './form-dialog';

const a = t.dash.users.workplaces;

/** Every active store, page by page (there are about eighty). */
async function allOutlets(): Promise<OutletDto[]> {
  const items: OutletDto[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 20; i++) {
    const page: { items: OutletDto[]; nextCursor?: string | null } = await api('GET', '/outlets', {
      query: { limit: 100, ...(cursor ? { cursor } : {}) },
    });
    items.push(...page.items);
    cursor = page.nextCursor ?? null;
    if (!cursor) break;
  }
  return items;
}

/**
 * The stores one DA may work at (D167): any stores in any regions. Search by our name, the Guardian
 * name or the city, narrow by region, tick the stores, save. The DA's start screen then lists
 * exactly these stores.
 */
export function WorkplacesDialog({
  user,
  onClose,
  onSaved,
}: {
  user: { id: string; fullName: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [stores, setStores] = useState<OutletDto[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [source, setSource] = useState<WorkplacesDto['source'] | null>(null);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('');
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useDebouncedValue(search.trim().toLowerCase(), 150);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [list, current] = await Promise.all([
          allOutlets(),
          api<WorkplacesDto>('GET', `/users/${user.id}/workplaces`),
        ]);
        if (!alive) return;
        setStores(list);
        setSource(current.source);
        // a DA still on the main region starts with nothing ticked: the choice is made here
        setPicked(
          new Set(current.source === 'ASSIGNED' ? current.outlets.map((o) => o.outletId) : []),
        );
      } catch (e) {
        if (alive) setError(describeError(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [user.id]);

  const regions = useMemo(
    () => [...new Set((stores ?? []).map((s) => s.regionName))].sort(),
    [stores],
  );
  const shown = useMemo(
    () =>
      (stores ?? []).filter((s) => {
        if (region && s.regionName !== region) return false;
        if (onlyPicked && !picked.has(s.id)) return false;
        if (!query) return true;
        return (
          s.name.toLowerCase().includes(query) ||
          s.guardianName.toLowerCase().includes(query) ||
          s.city.toLowerCase().includes(query)
        );
      }),
    [stores, region, onlyPicked, picked, query],
  );

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api('PUT', `/users/${user.id}/workplaces`, { body: { outletIds: [...picked] } });
      toast({ tone: 'success', title: fill(a.saved, { n: picked.size, name: user.fullName }) });
      onSaved();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  const pickedRegions = [
    ...new Set((stores ?? []).filter((s) => picked.has(s.id)).map((s) => s.regionName)),
  ];

  return (
    <FormDialog
      title={fill(a.title, { name: user.fullName })}
      description={a.hint}
      busy={busy}
      error={error}
      submitLabel={a.save}
      onClose={onClose}
      onSubmit={() => void save()}
      wide
    >
      {source === 'REGION' ? <p className="text-sm text-warning">{a.fromRegion}</p> : null}
      {source === 'NONE' ? <p className="text-sm text-warning">{a.none}</p> : null}
      <p role="status" className="text-sm font-medium">
        {fill(a.summary, { n: picked.size, regions: pickedRegions.length })}
        {pickedRegions.length > 0 ? ` (${pickedRegions.join(', ')})` : ''}
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {a.search}
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={a.searchHint}
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {a.region}
          <NativeSelect value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">{a.allRegions}</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-[var(--primary)]"
            checked={onlyPicked}
            onChange={(e) => setOnlyPicked(e.target.checked)}
          />
          {a.onlyPicked}
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={shown.length === 0}
          onClick={() =>
            setPicked((prev) => {
              const next = new Set(prev);
              for (const s of shown) next.add(s.id);
              return next;
            })
          }
        >
          {a.pickShown}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={picked.size === 0}
          onClick={() => setPicked(new Set())}
        >
          {a.clear}
        </Button>
      </div>
      {stores === null && !error ? (
        <p className="text-sm text-muted-foreground">{t.common.loading}</p>
      ) : null}
      <ul className="grid max-h-[45dvh] gap-1 overflow-y-auto rounded-2xl bg-muted/40 p-2">
        {shown.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[var(--primary)]"
                checked={picked.has(s.id)}
                onChange={(e) => toggle(s.id, e.target.checked)}
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-muted-foreground">
                  {s.guardianName !== s.name ? `${s.guardianName} · ` : ''}
                  {s.city} · {s.regionName}
                </span>
              </span>
            </label>
          </li>
        ))}
        {stores !== null && shown.length === 0 ? (
          <li className="p-2 text-sm text-muted-foreground">{a.empty}</li>
        ) : null}
      </ul>
    </FormDialog>
  );
}
