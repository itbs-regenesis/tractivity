'use client';

import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { SCORECARD_KINDS, type ScorecardKind } from '@/domain/scorecard';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ScorecardFieldBody, ScorecardFieldDto } from '@/lib/api-schemas-store';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { FormDialog } from './form-dialog';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';

const a = t.admin.scorecard.templateScreen;

type Draft = {
  key: string | undefined;
  label: string;
  section: string;
  kind: ScorecardKind;
  required: boolean;
  help: string;
  /** 1 is the top of the form; the stored sort number is made from it on save. */
  position: string;
  originalPosition: number | null;
  originalSortOrder: number | null;
  newSection: boolean;
  isActive: boolean;
  maxLength: string;
  unit: string;
  min: string;
  max: string;
  maxFiles: string;
  rows: string;
  choices: string;
};

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

function emptyDraft(position: number): Draft {
  return {
    key: undefined,
    label: '',
    section: '',
    kind: 'YESNO',
    required: false,
    help: '',
    position: String(position),
    originalPosition: null,
    originalSortOrder: null,
    newSection: false,
    isActive: true,
    maxLength: '1000',
    unit: '',
    min: '',
    max: '',
    maxFiles: '1',
    rows: '',
    choices: '',
  };
}

function draftOf(field: ScorecardFieldDto, position: number): Draft {
  return {
    key: field.key,
    label: field.label,
    section: field.section,
    kind: field.kind,
    required: field.required,
    help: field.help ?? '',
    position: String(position),
    originalPosition: position,
    originalSortOrder: field.sortOrder,
    newSection: false,
    isActive: field.isActive,
    maxLength: String(field.options.maxLength ?? 1000),
    unit: field.options.unit ?? '',
    min: field.options.min === undefined ? '' : String(field.options.min),
    max: field.options.max === undefined ? '' : String(field.options.max),
    maxFiles: String(field.options.maxFiles ?? 1),
    rows: (field.options.rows ?? []).join('\n'),
    choices: (field.options.choices ?? []).join('\n'),
  };
}

function bodyOf(draft: Draft): ScorecardFieldBody {
  const options: ScorecardFieldBody['options'] = {};
  if (draft.kind === 'TEXT') options.maxLength = Number(draft.maxLength) || 1000;
  if (draft.kind === 'NUMBER') {
    if (draft.unit.trim()) options.unit = draft.unit.trim();
    if (draft.min !== '') options.min = Number(draft.min);
    if (draft.max !== '') options.max = Number(draft.max);
  }
  if (draft.kind === 'PHOTO')
    options.maxFiles = Math.min(10, Math.max(1, Number(draft.maxFiles) || 1));
  if (draft.kind === 'MATRIX') {
    options.rows = lines(draft.rows);
    options.choices = lines(draft.choices);
  }
  return {
    ...(draft.key && { key: draft.key }),
    label: draft.label.trim(),
    section: draft.section.trim(),
    kind: draft.kind,
    required: draft.required,
    help: draft.help.trim() || null,
    options,
    // an untouched position keeps its stored number; a new position goes just above the question that holds it
    sortOrder:
      draft.originalSortOrder !== null && Number(draft.position) === draft.originalPosition
        ? draft.originalSortOrder
        : Math.max(1, Math.round(Number(draft.position) || 1) * 10 - 5),
    isActive: draft.isActive,
  };
}

export function ScorecardTemplate() {
  const { toast } = useToast();
  const list = useAsync(
    () =>
      api<{ items: ScorecardFieldDto[] }>('GET', '/scorecard-fields', {
        query: { includeInactive: 'true' },
      }),
    [],
  );
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = list.status === 'ready' ? list.data.items : [];
  const ordered = [...rows].sort((x, y) => x.sortOrder - y.sortOrder);
  const positionOf = new Map(ordered.map((r, i) => [r.key, i + 1]));
  const sections = [...new Set(rows.map((r) => r.section))];

  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/scorecard-fields', { body: bodyOf(editing) });
      toast({ tone: 'success', title: a.saved });
      setEditing(null);
      list.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const set = (patch: Partial<Draft>) => setEditing((d) => (d ? { ...d, ...patch } : d));

  return (
    <div className="grid gap-6">
      <PageHeader
        title={a.title}
        description={a.subtitle}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dasbor/scorecard">
                <ArrowLeft aria-hidden="true" />
                {a.back}
              </Link>
            </Button>
            <Button
              onClick={() => {
                setError(null);
                setEditing(emptyDraft(rows.length + 1));
              }}
            >
              <Plus aria-hidden="true" />
              {a.add}
            </Button>
          </>
        }
      />
      <Panel
        title={a.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={a.loadFailed}
        skeleton="table"
      >
        <SortableTable<ScorecardFieldDto>
          caption={a.title}
          rows={rows}
          rowKey={(r) => r.key}
          initialSort={{ key: 'order', direction: 'asc' }}
          pageSize={null}
          empty={<EmptyLine title={a.empty} />}
          rowClassName={(r) => (r.isActive ? undefined : 'opacity-60')}
          columns={[
            {
              key: 'order',
              header: a.col.order,
              align: 'right',
              sortValue: (r) => positionOf.get(r.key) ?? 0,
              cell: (r) => <span className="num">{positionOf.get(r.key)}</span>,
            },
            {
              key: 'label',
              header: a.col.label,
              sortValue: (r) => r.label,
              cell: (r) => (
                <span className="grid gap-0.5">
                  <span className="font-medium">{r.label}</span>
                  {r.required ? (
                    <span className="text-xs text-muted-foreground">{a.required}</span>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'kind',
              header: a.col.kind,
              sortValue: (r) => r.kind,
              cell: (r) => a.kind[r.kind],
            },
            {
              key: 'section',
              header: a.col.section,
              sortValue: (r) => r.section,
              cell: (r) => r.section,
            },
            {
              key: 'status',
              header: a.col.status,
              sortValue: (r) => (r.isActive ? 0 : 1),
              cell: (r) =>
                r.isActive ? (
                  <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
                    {t.admin.classification.variables.active}
                  </span>
                ) : (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
                    {a.inactive}
                  </span>
                ),
            },
            {
              key: 'edit',
              header: a.edit,
              cell: (r) => (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setError(null);
                    setEditing(draftOf(r, positionOf.get(r.key) ?? 1));
                  }}
                >
                  {a.edit}
                </Button>
              ),
            },
          ]}
        />
      </Panel>

      {editing ? (
        <FormDialog
          title={editing.key ? a.dialogEdit : a.dialogAdd}
          busy={busy}
          error={error}
          submitLabel={a.save}
          cancelLabel={a.cancel}
          onClose={() => setEditing(null)}
          onSubmit={() => void save()}
          wide
        >
          <Field label={a.label}>
            <Textarea
              value={editing.label}
              onChange={(e) => set({ label: e.target.value })}
              maxLength={300}
              rows={2}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={a.section} hint={a.sectionHint}>
              <NativeSelect
                value={editing.newSection ? '__new' : editing.section}
                onChange={(e) =>
                  e.target.value === '__new'
                    ? set({ newSection: true, section: '' })
                    : set({ newSection: false, section: e.target.value })
                }
                placeholder={t.common.choose}
              >
                <option value="">{t.common.choose}</option>
                {sections.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value="__new">{a.newSection}</option>
              </NativeSelect>
              {editing.newSection || sections.length === 0 ? (
                <Input
                  className="mt-2"
                  value={editing.section}
                  onChange={(e) => set({ section: e.target.value })}
                  maxLength={60}
                  placeholder={a.newSectionPlaceholder}
                  required
                />
              ) : null}
            </Field>
            <Field label={a.kindLabel} hint={editing.key ? a.kindLocked : undefined}>
              <NativeSelect
                value={editing.kind}
                disabled={Boolean(editing.key)}
                onChange={(e) => set({ kind: e.target.value as ScorecardKind })}
              >
                {SCORECARD_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {a.kind[k]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          {editing.kind === 'TEXT' ? (
            <Field label={a.maxLength}>
              <Input
                type="number"
                inputMode="numeric"
                className="num"
                min={10}
                max={2000}
                value={editing.maxLength}
                onChange={(e) => set({ maxLength: e.target.value })}
              />
            </Field>
          ) : null}
          {editing.kind === 'NUMBER' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={a.unit}>
                <Input
                  value={editing.unit}
                  onChange={(e) => set({ unit: e.target.value })}
                  maxLength={40}
                />
              </Field>
              <Field label={a.min}>
                <Input
                  type="number"
                  inputMode="numeric"
                  className="num"
                  value={editing.min}
                  onChange={(e) => set({ min: e.target.value })}
                />
              </Field>
              <Field label={a.max}>
                <Input
                  type="number"
                  inputMode="numeric"
                  className="num"
                  value={editing.max}
                  onChange={(e) => set({ max: e.target.value })}
                />
              </Field>
            </div>
          ) : null}
          {editing.kind === 'PHOTO' ? (
            <Field label={a.maxFiles}>
              <Input
                type="number"
                inputMode="numeric"
                className="num max-w-32"
                min={1}
                max={10}
                value={editing.maxFiles}
                onChange={(e) => set({ maxFiles: e.target.value })}
              />
            </Field>
          ) : null}
          {editing.kind === 'MATRIX' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={a.rows} hint={a.rowsHint}>
                <Textarea
                  value={editing.rows}
                  onChange={(e) => set({ rows: e.target.value })}
                  rows={5}
                />
              </Field>
              <Field label={a.choices} hint={a.choicesHint}>
                <Textarea
                  value={editing.choices}
                  onChange={(e) => set({ choices: e.target.value })}
                  rows={5}
                />
              </Field>
            </div>
          ) : null}

          <Field label={a.help}>
            <Input
              value={editing.help}
              onChange={(e) => set({ help: e.target.value })}
              maxLength={300}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr_1fr] sm:items-end">
            <Field label={a.sortOrder} hint={a.sortHint}>
              <Input
                type="number"
                inputMode="numeric"
                className="num"
                min={1}
                value={editing.position}
                onChange={(e) => set({ position: e.target.value })}
              />
            </Field>
            <div className="flex min-h-12 items-center gap-3">
              <Switch
                id="q-required"
                checked={editing.required}
                onCheckedChange={(v) => set({ required: v })}
              />
              <label htmlFor="q-required" className="text-sm font-medium">
                {a.requiredLabel}
              </label>
            </div>
            <div className="flex min-h-12 items-center gap-3">
              <Switch
                id="q-active"
                checked={editing.isActive}
                onCheckedChange={(v) => set({ isActive: v })}
              />
              <label htmlFor="q-active" className="text-sm font-medium">
                {a.active}
              </label>
            </div>
          </div>
        </FormDialog>
      ) : null}
    </div>
  );
}
