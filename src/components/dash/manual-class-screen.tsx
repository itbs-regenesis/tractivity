'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { RenderBoundary } from '@/components/states/render-boundary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { RegionDto } from '@/lib/api-schemas';
import type { ManualListDto, StoreClassificationDto } from '@/lib/api-schemas-store';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { ClassChip } from './stock-live-screen';

const a = t.admin.manualClass;

/** SPV, Manager and Superadmin choose the class of a store by hand; the choice beats the rules until removed. */
export function ManualClassScreen() {
  return (
    <div className="grid gap-6">
      <PageHeader title={a.title} description={a.subtitle} />
      <RenderBoundary title={a.drawFailed} retryLabel={t.admin.classification.errorRetry}>
        <Body />
      </RenderBoundary>
    </div>
  );
}

function Body() {
  const { toast } = useToast();
  const list = useAsync(() => api<ManualListDto>('GET', '/classification/manual'), []);
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const [regionId, setRegionId] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim().toLowerCase(), 200);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulkClass, setBulkClass] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = list.status === 'ready' ? list.data : null;
  const classes = data?.classes ?? [];
  const regionList = regions.status === 'ready' ? regions.data.items : [];

  const rows = useMemo(() => {
    const all = data?.stores ?? [];
    return all.filter((r) => {
      if (regionId && r.regionName !== regionList.find((g) => g.id === regionId)?.name) {
        return false;
      }
      if (classFilter === '-') {
        if (r.classCode) return false;
      } else if (classFilter === 'manual') {
        if (!r.manual) return false;
      } else if (classFilter && r.classCode !== classFilter) return false;
      if (
        query &&
        !(
          r.outletName.toLowerCase().includes(query) ||
          r.guardianName.toLowerCase().includes(query) ||
          r.city.toLowerCase().includes(query)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [data, regionId, regionList, classFilter, query]);

  async function bulk(classCode: string | null) {
    if (selected.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ changed: number; unchanged: number }>(
        'POST',
        '/classification/manual/bulk',
        {
          body: {
            outletIds: [...selected],
            classCode,
            ...(bulkNote.trim() && { note: bulkNote.trim() }),
          },
        },
      );
      toast({
        tone: 'success',
        title: fill(classCode ? a.bulkDone : a.bulkCleared, { n: res.changed }),
      });
      setSelected(new Set());
      list.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const allShown = rows.length > 0 && rows.every((r) => selected.has(r.outletId));

  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{a.hint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-48 gap-1 text-xs font-medium text-muted-foreground">
          {a.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{a.allRegions}</option>
            {regionList.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid min-w-44 gap-1 text-xs font-medium text-muted-foreground">
          {a.classFilter}
          <NativeSelect value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">{a.allClasses}</option>
            <option value="manual">{a.onlyManual}</option>
            <option value="-">{a.noClass}</option>
            {classes.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid min-w-56 gap-1 text-xs font-medium text-muted-foreground">
          {a.search}
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={a.searchHint}
          />
        </label>
        <Button
          variant="outline"
          disabled={rows.length === 0}
          onClick={() =>
            setSelected((prev) => {
              const next = new Set(prev);
              for (const r of rows) {
                if (allShown) next.delete(r.outletId);
                else next.add(r.outletId);
              }
              return next;
            })
          }
        >
          {allShown ? a.unselectAll : a.selectAll}
        </Button>
      </div>

      {selected.size > 0 ? (
        <section
          aria-label={a.bulkTitle}
          className="grid gap-3 rounded-3xl bg-card p-4 clay-flat sm:grid-cols-[auto_auto_1fr_auto]"
        >
          <p className="self-center text-sm font-bold">{fill(a.selected, { n: selected.size })}</p>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {a.chooseClass}
            <NativeSelect value={bulkClass} onChange={(e) => setBulkClass(e.target.value)}>
              <option value="">{a.pick}</option>
              {classes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {a.note}
            <Input
              value={bulkNote}
              maxLength={300}
              onChange={(e) => setBulkNote(e.target.value)}
              placeholder={a.noteHint}
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <Button loading={busy} disabled={!bulkClass} onClick={() => void bulk(bulkClass)}>
              {a.applyToSelected}
            </Button>
            <Button variant="outline" loading={busy} onClick={() => void bulk(null)}>
              {a.clearSelected}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger sm:col-span-4">
              {error}
            </p>
          ) : null}
        </section>
      ) : null}

      <Panel
        title={a.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={a.loadFailed}
        skeleton="table"
      >
        <SortableTable<StoreClassificationDto>
          caption={a.title}
          rows={rows}
          rowKey={(r) => r.outletId}
          initialSort={{ key: 'store', direction: 'asc' }}
          empty={<EmptyLine title={a.empty} />}
          columns={[
            {
              key: 'pick',
              header: a.col.pick,
              cell: (r) => (
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--primary)]"
                  aria-label={fill(a.selectOne, { store: r.outletName })}
                  checked={selected.has(r.outletId)}
                  onChange={(e) =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(r.outletId);
                      else next.delete(r.outletId);
                      return next;
                    })
                  }
                />
              ),
            },
            {
              key: 'store',
              header: a.col.store,
              sortValue: (r) => r.outletName,
              cell: (r) => (
                <span className="block">
                  <span className="block font-bold">{r.outletName}</span>
                  {r.guardianName !== r.outletName ? (
                    <span className="block text-xs text-muted-foreground">{r.guardianName}</span>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'region',
              header: a.col.region,
              sortValue: (r) => r.regionName,
              cell: (r) => r.regionName,
            },
            {
              key: 'computed',
              header: a.col.computed,
              sortValue: (r) => r.computedClassCode ?? 'zzz',
              cell: (r) => <ClassChip code={r.computedClassCode} />,
            },
            {
              key: 'manual',
              header: a.col.manual,
              sortValue: (r) => r.manual?.classCode ?? 'zzz',
              cell: (r) => (
                <ManualRow
                  row={r}
                  classes={classes}
                  onSaved={() => {
                    toast({ tone: 'success', title: a.saved });
                    list.reload();
                  }}
                />
              ),
            },
          ]}
        />
      </Panel>
    </div>
  );
}

/** One store: the class choice, the note and the save button. */
function ManualRow({
  row,
  classes,
  onSaved,
}: {
  row: StoreClassificationDto;
  classes: ManualListDto['classes'];
  onSaved: () => void;
}) {
  const [classCode, setClassCode] = useState(row.manual?.classCode ?? '');
  const [note, setNote] = useState(row.manual?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = classCode !== (row.manual?.classCode ?? '') || note !== (row.manual?.note ?? '');

  async function save(next: string | null) {
    setBusy(true);
    setError(null);
    try {
      await api('PUT', `/classification/manual/${row.outletId}`, {
        body: { classCode: next, ...(next && note.trim() && { note: note.trim() }) },
      });
      onSaved();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-72 gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label={fill(a.chooseFor, { store: row.outletName })}
          className="min-w-36"
          value={classCode}
          onChange={(e) => setClassCode(e.target.value)}
        >
          <option value="">{a.byRules}</option>
          {classes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
        <Input
          aria-label={fill(a.noteFor, { store: row.outletName })}
          className="min-w-40 max-w-64"
          value={note}
          maxLength={300}
          placeholder={a.noteHint}
          onChange={(e) => setNote(e.target.value)}
        />
        {changed ? (
          <Button
            size="sm"
            loading={busy}
            onClick={() => void save(classCode === '' ? null : classCode)}
          >
            {a.save}
          </Button>
        ) : null}
      </div>
      {row.manual ? (
        <span className="text-xs text-muted-foreground">
          {fill(a.setBy, { name: row.manual.setByName, date: row.manual.setAt.slice(0, 10) })}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
