'use client';

import { Check, ClipboardPaste } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { RenderBoundary } from '@/components/states/render-boundary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { type PasteResult, parseNumberId, parsePaste } from '@/domain/classification-paste';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { RegionDto } from '@/lib/api-schemas';
import type { MatrixDto } from '@/lib/api-schemas-store';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { EmptyLine, Panel } from './panels';

const m = t.admin.classification.matrix;

type Cell = number | string | boolean | null;
type Variable = MatrixDto['variables'][number];
type Row = MatrixDto['stores'][number];

function toText(value: Cell | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

/** The text of a cell as the value the server stores, or `undefined` when it cannot be read. */
function fromText(text: string, variable: Variable): Cell | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (variable.kind === 'NUMBER') return parseNumberId(trimmed) ?? undefined;
  if (variable.kind === 'BOOLEAN') return trimmed === 'true';
  return trimmed;
}

/** Focuses the cell above or below in the same column. */
function focusNeighbour(from: HTMLElement, step: number) {
  const next = from
    .closest('table')
    ?.querySelector<HTMLElement>(
      `[data-col="${from.dataset.col}"][data-row="${Number(from.dataset.row) + step}"]`,
    );
  next?.focus();
}

export function MatrixTab() {
  return (
    <RenderBoundary title={m.drawFailed} retryLabel={t.admin.classification.errorRetry}>
      <MatrixBody />
    </RenderBoundary>
  );
}

function MatrixBody() {
  const { toast } = useToast();
  const matrix = useAsync(() => api<MatrixDto>('GET', '/classification/matrix'), []);
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const [regionId, setRegionId] = useState('');
  const [search, setSearch] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const query = useDebouncedValue(search.trim().toLowerCase(), 200);
  // The values as the person sees them, updated cell by cell after each save.
  const [overrides, setOverrides] = useState<Record<string, Cell>>({});

  const data = matrix.status === 'ready' ? matrix.data : null;
  const variables = data?.variables ?? [];
  const cellValue = useCallback(
    (row: Row, key: string): Cell => {
      const k = `${row.outletId}:${key}`;
      return k in overrides ? (overrides[k] ?? null) : (row.values[key] ?? null);
    },
    [overrides],
  );

  const rows = useMemo(() => {
    const all = data?.stores ?? [];
    return all.filter((r) => {
      if (regionId && r.regionId !== regionId) return false;
      if (query && !r.outletName.toLowerCase().includes(query)) return false;
      if (onlyEmpty && !variables.some((v) => cellValue(r, v.key) === null)) return false;
      return true;
    });
  }, [data, regionId, query, onlyEmpty, variables, cellValue]);

  async function save(row: Row, variable: Variable, value: Cell) {
    await api('POST', '/classification/matrix/bulk', {
      body: { entries: [{ outletId: row.outletId, key: variable.key, value }] },
    });
    setOverrides((o) => ({ ...o, [`${row.outletId}:${variable.key}`]: value }));
  }

  const regionList = regions.status === 'ready' ? regions.data.items : [];
  const status = matrix.status === 'error' ? 'error' : matrix.status;

  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{m.hint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-48 gap-1 text-xs font-medium text-muted-foreground">
          {m.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{m.allRegions}</option>
            {regionList.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid min-w-56 gap-1 text-xs font-medium text-muted-foreground">
          {m.search}
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={m.searchHint}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-[var(--primary)]"
            checked={onlyEmpty}
            onChange={(e) => setOnlyEmpty(e.target.checked)}
          />
          {m.onlyEmpty}
        </label>
        <Button variant="outline" onClick={() => setPasteOpen((open) => !open)}>
          <ClipboardPaste aria-hidden="true" className="size-4" />
          {m.pasteOpen}
        </Button>
      </div>

      {pasteOpen && data ? (
        <PastePanel
          data={data}
          onDone={() => {
            setPasteOpen(false);
            setOverrides({});
            matrix.reload();
            toast({ tone: 'success', title: m.pasted });
          }}
        />
      ) : null}

      <Panel
        title={t.admin.classification.values.title}
        status={status}
        onRetry={matrix.reload}
        errorTitle={t.admin.classification.values.loadFailed}
        skeleton="table"
      >
        {variables.length === 0 ? (
          <EmptyLine title={t.admin.classification.values.noManual} />
        ) : rows.length === 0 ? (
          <EmptyLine title={m.noRows} />
        ) : (
          <div className="max-h-[70dvh] overflow-auto rounded-2xl">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <caption className="sr-only">{t.admin.classification.values.title}</caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 min-w-56 bg-card px-3 py-2 text-left font-bold"
                  >
                    {m.col.store}
                  </th>
                  {variables.map((v) => (
                    <th
                      key={v.key}
                      scope="col"
                      className="sticky top-0 z-20 min-w-44 bg-card px-3 py-2 text-left align-top font-bold"
                    >
                      <span className="block">
                        {v.label}
                        {v.unit ? (
                          <span className="font-normal text-muted-foreground"> ({v.unit})</span>
                        ) : null}
                      </span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {v.usedBy.length > 0
                          ? fill(m.usedBy, { rules: v.usedBy.join('; ') })
                          : m.unused}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={row.outletId} className="odd:bg-muted/30">
                    <th
                      scope="row"
                      className="sticky left-0 z-10 min-w-56 bg-card px-3 py-1.5 text-left font-medium"
                    >
                      <span className="block font-bold">{row.outletName}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {row.regionName}
                      </span>
                    </th>
                    {variables.map((v) => (
                      <td key={v.key} className="px-2 py-1.5 align-top">
                        <MatrixCell
                          variable={v}
                          rowIndex={rowIndex}
                          current={cellValue(row, v.key)}
                          label={`${v.label}, ${row.outletName}`}
                          onSave={(value) => save(row, v, value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

type CellState = 'idle' | 'saving' | 'saved' | 'error';

function MatrixCell({
  variable,
  rowIndex,
  current,
  label,
  onSave,
}: {
  variable: Variable;
  rowIndex: number;
  current: Cell;
  label: string;
  onSave: (value: Cell) => Promise<void>;
}) {
  const [draft, setDraft] = useState(toText(current));
  const [state, setState] = useState<CellState>('idle');
  const [error, setError] = useState<string | null>(null);

  // a value that changed from outside (a paste, a reload) replaces the draft
  useEffect(() => {
    setDraft(toText(current));
  }, [current]);

  // the "saved" mark fades away by itself
  useEffect(() => {
    if (state !== 'saved') return;
    const id = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(id);
  }, [state]);

  async function commit(text: string) {
    if (text === toText(current)) return;
    const value = fromText(text, variable);
    if (value === undefined) {
      setState('error');
      setError(m.unreadable);
      return;
    }
    setState('saving');
    setError(null);
    try {
      await onSave(value);
      setState('saved');
    } catch (e) {
      setState('error');
      setError(describeError(e));
    }
  }

  const common = { 'data-col': variable.key, 'data-row': rowIndex, 'aria-label': label } as const;

  return (
    <div className="grid gap-0.5">
      <div className="flex items-center gap-1.5">
        {variable.kind === 'BOOLEAN' || variable.kind === 'CHOICE' ? (
          <NativeSelect
            {...common}
            className="min-w-36"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              void commit(e.target.value);
            }}
          >
            <option value="">{m.empty}</option>
            {variable.kind === 'BOOLEAN' ? (
              <>
                <option value="true">{t.admin.classification.values.yes}</option>
                <option value="false">{t.admin.classification.values.no}</option>
              </>
            ) : (
              variable.choices.map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))
            )}
          </NativeSelect>
        ) : (
          <Input
            {...common}
            className={cn(
              'min-w-32',
              variable.kind === 'NUMBER' && 'num',
              state === 'error' && 'border-danger',
            )}
            type="text"
            inputMode={variable.kind === 'NUMBER' ? 'decimal' : 'text'}
            maxLength={200}
            value={draft}
            placeholder={m.empty}
            onChange={(e) => {
              setDraft(e.target.value);
              if (state !== 'idle') setState('idle');
            }}
            onBlur={() => void commit(draft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void commit(draft);
                focusNeighbour(e.currentTarget, 1);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusNeighbour(e.currentTarget, 1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                focusNeighbour(e.currentTarget, -1);
              } else if (e.key === 'Escape') {
                setDraft(toText(current));
                setState('idle');
              }
            }}
          />
        )}
        <span aria-live="polite" className="w-5 shrink-0">
          {state === 'saved' ? (
            <>
              <Check aria-hidden="true" className="size-4 text-success" />
              <span className="sr-only">{m.saved}</span>
            </>
          ) : state === 'saving' ? (
            <span className="text-xs text-muted-foreground">...</span>
          ) : null}
        </span>
      </div>
      {state === 'error' && error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function PastePanel({ data, onDone }: { data: MatrixDto; onDone: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result: PasteResult | null = useMemo(
    () =>
      text.trim() === ''
        ? null
        : parsePaste(
            text,
            data.variables.map((v) => ({
              key: v.key,
              label: v.label,
              kind: v.kind,
              choices: v.choices,
            })),
            data.stores.map((s) => ({ outletId: s.outletId, outletName: s.outletName })),
          ),
    [text, data],
  );
  const stores = result ? new Set(result.entries.map((e) => e.outletId)).size : 0;

  async function apply() {
    if (!result || result.entries.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (let i = 0; i < result.entries.length; i += 1000) {
        await api('POST', '/classification/matrix/bulk', {
          body: {
            entries: result.entries.slice(i, i + 1000).map((e) => ({
              outletId: e.outletId,
              key: e.key,
              value: e.value,
            })),
          },
        });
      }
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={m.pasteTitle} className="grid gap-3 rounded-3xl bg-card p-4 clay-flat">
      <h3 className="font-bold">{m.pasteTitle}</h3>
      <p className="text-sm text-muted-foreground">{m.pasteHint}</p>
      <Textarea
        aria-label={m.pasteTitle}
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={m.pastePlaceholder}
        className="font-mono text-xs"
      />
      {result ? (
        <div className="grid gap-2 text-sm">
          <p>
            {fill(m.pastePreview, {
              values: result.entries.length,
              stores,
              problems: result.problems.length,
            })}
          </p>
          {result.problems.length > 0 ? (
            <ul className="grid max-h-40 gap-0.5 overflow-y-auto text-danger">
              {result.problems.slice(0, 50).map((p) => (
                <li key={`${p.line}:${p.text}`}>
                  {fill(m.pasteLine, { line: p.line })}: {p.text}
                </li>
              ))}
            </ul>
          ) : null}
          {result.entries.length > 0 ? (
            <ul className="grid max-h-40 gap-0.5 overflow-y-auto text-xs text-muted-foreground">
              {result.entries.slice(0, 40).map((e) => (
                <li key={`${e.outletId}:${e.key}`}>
                  {e.outletName}: {e.label} {'->'}{' '}
                  {e.value === null
                    ? m.cleared
                    : typeof e.value === 'boolean'
                      ? e.value
                        ? t.admin.classification.values.yes
                        : t.admin.classification.values.no
                      : String(e.value)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div>
        <Button
          loading={busy}
          disabled={!result || result.entries.length === 0}
          onClick={() => void apply()}
        >
          {m.pasteApply}
        </Button>
      </div>
    </section>
  );
}
