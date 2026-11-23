'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { RenderBoundary } from '@/components/states/render-boundary';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  type ConditionOp,
  OP_LABEL,
  opsFor,
  STORE_VARIABLE_KINDS,
  STORE_VARIABLE_SOURCES,
  type StoreVariableKind,
  type StoreVariableSource,
} from '@/domain/classification';
import { HOW_IT_WORKS, showValueText } from '@/domain/classification-text';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { RegionDto } from '@/lib/api-schemas';
import type {
  ClassificationConfigDto,
  ClassificationExplainDto,
  ClassificationResultDto,
  ClassRuleBody,
  PreviewDto,
  ScorecardFieldDto,
  StoreClassBody,
  StoreClassDto,
  StoreClassificationDto,
  StoreVariableBody,
  StoreVariableDto,
} from '@/lib/api-schemas-store';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { MatrixTab } from './classification-matrix';
import { FormDialog } from './form-dialog';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { ClassChip } from './stock-live-screen';

const a = t.admin.classification;

/** Any value as text. Total: an unexpected shape prints as text and never breaks the page. */
function showValue(value: unknown, unit?: string | null): string {
  if (typeof value === 'boolean') return value ? a.values.yes : a.values.no;
  return showValueText(value, unit);
}

export function ClassificationScreen({ isManager }: { isManager: boolean }) {
  const [tab, setTab] = useState('results');
  const [attempt, setAttempt] = useState(0);
  return (
    <div className="grid gap-6">
      <PageHeader title={a.title} description={a.subtitle} />
      <RenderBoundary
        key={attempt}
        title={a.drawFailed}
        retryLabel={a.errorRetry}
        onRetry={() => setAttempt((n) => n + 1)}
      >
        {isManager ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="results">{a.tabs.results}</TabsTrigger>
              <TabsTrigger value="variables">{a.tabs.variables}</TabsTrigger>
              <TabsTrigger value="classes">{a.tabs.classes}</TabsTrigger>
              <TabsTrigger value="values">{a.tabs.values}</TabsTrigger>
            </TabsList>
            <TabsContent value="results" className="mt-4">
              <ResultsTab />
            </TabsContent>
            <TabsContent value="variables" className="mt-4">
              <VariablesTab />
            </TabsContent>
            <TabsContent value="classes" className="mt-4">
              <ClassesTab />
            </TabsContent>
            <TabsContent value="values" className="mt-4">
              <MatrixTab />
            </TabsContent>
          </Tabs>
        ) : (
          <ResultsTab />
        )}
      </RenderBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------

function ResultsTab() {
  const [regionId, setRegionId] = useState('');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim().toLowerCase(), 200);
  const [explainId, setExplainId] = useState<string | null>(null);
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const result = useAsync(
    () =>
      api<ClassificationResultDto>('GET', '/classification', {
        query: { ...(regionId && { regionId }) },
      }),
    [regionId],
    { pollMs: 60_000 },
  );
  const regionList = regions.status === 'ready' ? regions.data.items : [];
  const allStores = result.status === 'ready' ? result.data.stores : [];
  const stores = query
    ? allStores.filter(
        (r) =>
          r.outletName.toLowerCase().includes(query) ||
          r.guardianName.toLowerCase().includes(query) ||
          r.city.toLowerCase().includes(query),
      )
    : allStores;
  const counts = result.status === 'ready' ? Object.entries(result.data.counts) : [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-48 gap-1 text-xs font-medium text-muted-foreground">
          {a.results.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{a.results.allRegions}</option>
            {regionList.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid min-w-56 gap-1 text-xs font-medium text-muted-foreground">
          {a.results.search}
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={a.results.searchHint}
          />
        </label>
        {counts.length > 0 ? (
          <ul className="flex flex-wrap items-center gap-2" aria-label={a.results.counts}>
            {counts.map(([code, n]) => (
              <li
                key={code}
                className="inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-sm clay-flat"
              >
                <ClassChip code={code} />
                <span className="num font-bold">{n}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">{a.results.note}</p>
      <Panel
        title={a.tabs.results}
        status={result.status}
        onRetry={result.reload}
        errorTitle={a.results.loadFailed}
        skeleton="table"
      >
        <SortableTable<StoreClassificationDto>
          caption={a.title}
          rows={stores}
          rowKey={(r) => r.outletId}
          initialSort={{ key: 'cls', direction: 'asc' }}
          empty={<EmptyLine title={a.results.empty} />}
          columns={[
            {
              key: 'store',
              header: a.results.col.store,
              sortValue: (r) => r.outletName,
              cell: (r) => <span className="font-bold">{r.outletName}</span>,
            },
            {
              key: 'region',
              header: a.results.col.region,
              sortValue: (r) => r.regionName,
              cell: (r) => r.regionName,
            },
            {
              key: 'cls',
              header: a.results.col.cls,
              sortValue: (r) => r.classCode ?? 'zzz',
              cell: (r) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <ClassChip code={r.classCode} />
                  {r.manual ? (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-text">
                      {a.results.manualBadge}
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'computed',
              header: a.results.col.computed,
              sortValue: (r) => r.computedClassCode ?? 'zzz',
              cell: (r) =>
                r.manual && r.computedClassCode !== r.classCode ? (
                  <ClassChip code={r.computedClassCode} />
                ) : (
                  <span className="text-muted-foreground">{'-'}</span>
                ),
            },
            {
              key: 'rule',
              header: a.results.col.rule,
              sortValue: (r) => r.ruleName ?? '',
              cell: (r) =>
                r.manual ? (
                  <span className="text-muted-foreground">{a.results.byManual}</span>
                ) : r.ruleName ? (
                  r.ruleName
                ) : (
                  <span className="text-muted-foreground">
                    {r.classCode ? a.results.byDefault : a.results.noClass}
                  </span>
                ),
            },
            {
              key: 'why',
              header: a.results.col.why,
              cell: (r) => (
                <Button size="sm" variant="outline" onClick={() => setExplainId(r.outletId)}>
                  {a.results.why}
                </Button>
              ),
            },
          ]}
        />
      </Panel>
      {explainId ? <ExplainDialog outletId={explainId} onClose={() => setExplainId(null)} /> : null}
    </div>
  );
}

function ExplainDialog({ outletId, onClose }: { outletId: string; onClose: () => void }) {
  const data = useAsync(
    () => api<ClassificationExplainDto>('GET', `/classification/explain/${outletId}`),
    [outletId],
  );
  const e = data.status === 'ready' ? data.data : null;
  const title = e
    ? fill(e.classCode ? a.explain.title : a.explain.noClass, {
        store: e.outletName,
        cls: e.classCode ?? '',
      })
    : a.results.why;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {e
              ? e.ruleName
                ? fill(a.explain.byRule, { rule: e.ruleName })
                : a.explain.byDefault
              : ''}
          </DialogDescription>
        </DialogHeader>
        {data.status === 'loading' ? (
          <p className="text-sm text-muted-foreground">{t.common.loading}</p>
        ) : null}
        {data.status === 'error' ? (
          <p role="alert" className="text-sm text-danger">
            {a.results.loadFailed}
          </p>
        ) : null}
        {e ? (
          <RenderBoundary title={a.explain.drawFailed} retryLabel={a.errorRetry}>
            <div className="grid gap-4">
              <p className="rounded-2xl bg-secondary/60 p-3 text-sm font-medium">{e.reason}</p>
              {e.manual ? (
                <p className="text-sm text-muted-foreground">
                  {fill(a.explain.manualBy, { name: e.manual.setByName })}
                  {e.manual.note ? ` ${a.explain.manualNote}: ${e.manual.note}` : ''}
                  {e.computedClassCode
                    ? ` ${fill(a.explain.computedWas, { cls: e.computedClassCode })}`
                    : ''}
                </p>
              ) : null}
              {e.trace.length === 0 ? (
                <p className="text-sm text-muted-foreground">{a.explain.noRules}</p>
              ) : null}
              {e.trace.map((group) => (
                <section key={group.classCode} className="grid gap-2">
                  <h3 className="flex items-center gap-2 text-sm">
                    <ClassChip code={group.classCode} />
                  </h3>
                  {group.rules.map((rule) => (
                    <div key={rule.ruleId} className="grid gap-2 rounded-2xl bg-muted/60 p-3">
                      <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                        <span>
                          {rule.ruleName}
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {fill(a.explain.position, { n: rule.position })}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-xs font-bold',
                            rule.matched
                              ? 'bg-success-soft text-success'
                              : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {rule.matched ? a.explain.matched : a.explain.notMatched}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">{rule.summary}</p>
                      {!rule.matched && rule.whyNot.length > 0 ? (
                        <ul className="grid gap-0.5 text-sm text-danger">
                          {rule.whyNot.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      ) : null}
                      <ul className="grid gap-1 text-sm">
                        {rule.conditions.map((c) => (
                          <li
                            key={`${c.variable}:${c.op}:${String(c.expected)}`}
                            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                          >
                            <span>
                              <span className="font-medium">{c.label}</span> {OP_LABEL[c.op]}{' '}
                              <span className="num font-bold">{showValue(c.expected)}</span>
                            </span>
                            <span className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">
                                {a.explain.actual}:{' '}
                                <span className="num">{showValue(c.actual)}</span>
                              </span>
                              <span
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-xs font-bold',
                                  c.result === true
                                    ? 'bg-success-soft text-success'
                                    : c.result === false
                                      ? 'bg-danger-soft text-danger'
                                      : 'bg-warning-soft text-warning',
                                )}
                              >
                                {c.result === true
                                  ? a.explain.pass
                                  : c.result === false
                                    ? a.explain.fail
                                    : a.explain.unknown}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
              <details className="rounded-2xl bg-muted/40 p-3 text-sm">
                <summary className="min-h-11 cursor-pointer py-2 font-bold">
                  {a.explain.howTitle}
                </summary>
                <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
                  {HOW_IT_WORKS.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ol>
              </details>
            </div>
          </RenderBoundary>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {a.explain.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Variables
// ---------------------------------------------------------------------------------------------

type VarDraft = {
  key: string | undefined;
  label: string;
  kind: StoreVariableKind;
  source: StoreVariableSource;
  unit: string;
  choices: string;
  days: string;
  fieldKey: string;
  isActive: boolean;
};

const MEASURED_NUMBER: StoreVariableSource[] = [
  'TRAFFIC_VISITORS_AVG',
  'UNITS_PER_DAY_AVG',
  'SCORECARD_SCORE',
];

function VariablesTab() {
  const { toast } = useToast();
  const config = useAsync(() => api<ClassificationConfigDto>('GET', '/classification/config'), []);
  const fields = useAsync(
    () =>
      api<{ items: ScorecardFieldDto[] }>('GET', '/scorecard-fields', {
        query: { includeInactive: 'true' },
      }),
    [],
  );
  const [editing, setEditing] = useState<VarDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rows = config.status === 'ready' ? config.data.variables : [];
  const fieldList = fields.status === 'ready' ? fields.data.items : [];
  const set = (patch: Partial<VarDraft>) => setEditing((d) => (d ? { ...d, ...patch } : d));

  const open = (variable?: StoreVariableDto) => {
    setError(null);
    setEditing(
      variable
        ? {
            key: variable.key,
            label: variable.label,
            kind: variable.kind,
            source: variable.source,
            unit: variable.unit ?? '',
            choices: variable.choices.join('\n'),
            days: String(variable.sourceConfig.days ?? 30),
            fieldKey: variable.sourceConfig.fieldKey ?? '',
            isActive: variable.isActive,
          }
        : {
            key: undefined,
            label: '',
            kind: 'NUMBER',
            source: 'MANUAL',
            unit: '',
            choices: '',
            days: '30',
            fieldKey: '',
            isActive: true,
          },
    );
  };

  async function save() {
    if (!editing) return;
    const kind = MEASURED_NUMBER.includes(editing.source) ? 'NUMBER' : editing.kind;
    const body: StoreVariableBody = {
      ...(editing.key && { key: editing.key }),
      label: editing.label.trim(),
      kind,
      unit: editing.unit.trim() || null,
      choices:
        kind === 'CHOICE'
          ? editing.choices
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
          : [],
      source: editing.source,
      sourceConfig: {
        ...(editing.source === 'TRAFFIC_VISITORS_AVG' || editing.source === 'UNITS_PER_DAY_AVG'
          ? { days: Math.min(365, Math.max(1, Math.round(Number(editing.days) || 30))) }
          : {}),
        ...(editing.source === 'SCORECARD_FIELD' ? { fieldKey: editing.fieldKey } : {}),
      },
      isActive: editing.isActive,
    };
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/classification/variables', { body });
      toast({ tone: 'success', title: a.variables.saved });
      setEditing(null);
      config.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{a.variables.hint}</p>
        <Button onClick={() => open()}>
          <Plus aria-hidden="true" />
          {a.variables.add}
        </Button>
      </div>
      <Panel
        title={a.tabs.variables}
        status={config.status}
        onRetry={config.reload}
        errorTitle={a.variables.loadFailed}
        skeleton="table"
      >
        <SortableTable<StoreVariableDto>
          caption={a.tabs.variables}
          rows={rows}
          rowKey={(r) => r.key}
          pageSize={null}
          empty={<EmptyLine title={a.variables.empty} />}
          rowClassName={(r) => (r.isActive ? undefined : 'opacity-60')}
          columns={[
            {
              key: 'label',
              header: a.variables.col.label,
              sortValue: (r) => r.label,
              cell: (r) => <span className="font-bold">{r.label}</span>,
            },
            {
              key: 'key',
              header: a.variables.col.key,
              cell: (r) => <code className="text-xs">{r.key}</code>,
            },
            {
              key: 'kind',
              header: a.variables.col.kind,
              sortValue: (r) => r.kind,
              cell: (r) => a.variables.kind[r.kind],
            },
            {
              key: 'source',
              header: a.variables.col.source,
              sortValue: (r) => r.source,
              cell: (r) => a.variables.sourceShort[r.source],
            },
            { key: 'unit', header: a.variables.col.unit, cell: (r) => r.unit ?? '-' },
            {
              key: 'status',
              header: a.variables.col.status,
              sortValue: (r) => (r.isActive ? 0 : 1),
              cell: (r) => (r.isActive ? a.variables.active : a.variables.inactive),
            },
            {
              key: 'edit',
              header: t.common.edit,
              cell: (r) => (
                <Button size="sm" variant="outline" onClick={() => open(r)}>
                  {t.common.edit}
                </Button>
              ),
            },
          ]}
        />
      </Panel>

      {editing ? (
        <FormDialog
          title={editing.key ? a.variables.dialogEdit : a.variables.dialogAdd}
          busy={busy}
          error={error}
          submitLabel={a.variables.save}
          cancelLabel={a.variables.cancel}
          onClose={() => setEditing(null)}
          onSubmit={() => void save()}
        >
          <Field label={a.variables.label}>
            <Input
              value={editing.label}
              onChange={(e) => set({ label: e.target.value })}
              maxLength={120}
              disabled={editing.source === 'OUTLET_ATTRIBUTE'}
              required
            />
          </Field>
          <Field label={a.variables.sourceLabel}>
            <NativeSelect
              value={editing.source}
              disabled={Boolean(editing.key)}
              onChange={(e) => set({ source: e.target.value as StoreVariableSource })}
            >
              {STORE_VARIABLE_SOURCES.filter(
                (s) => s !== 'OUTLET_ATTRIBUTE' || editing.source === 'OUTLET_ATTRIBUTE',
              ).map((s) => (
                <option key={s} value={s}>
                  {a.variables.source[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {editing.source === 'MANUAL' || editing.source === 'SCORECARD_FIELD' ? (
            <Field label={a.variables.kindLabel}>
              <NativeSelect
                value={editing.kind}
                onChange={(e) => set({ kind: e.target.value as StoreVariableKind })}
              >
                {STORE_VARIABLE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {a.variables.kind[k]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          {editing.source === 'SCORECARD_FIELD' ? (
            <Field label={a.variables.field}>
              <NativeSelect
                value={editing.fieldKey}
                onChange={(e) => set({ fieldKey: e.target.value })}
              >
                <option value="">{t.common.choose}</option>
                {fieldList.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          {editing.source === 'TRAFFIC_VISITORS_AVG' || editing.source === 'UNITS_PER_DAY_AVG' ? (
            <Field label={a.variables.days}>
              <Input
                type="number"
                inputMode="numeric"
                className="num max-w-32"
                min={1}
                max={365}
                value={editing.days}
                onChange={(e) => set({ days: e.target.value })}
              />
            </Field>
          ) : null}
          {editing.kind === 'CHOICE' && !MEASURED_NUMBER.includes(editing.source) ? (
            <Field label={a.variables.choices}>
              <Textarea
                value={editing.choices}
                onChange={(e) => set({ choices: e.target.value })}
                rows={4}
              />
            </Field>
          ) : null}
          <Field label={a.variables.unit} hint={a.variables.unitHint}>
            <Input
              value={editing.unit}
              onChange={(e) => set({ unit: e.target.value })}
              maxLength={40}
            />
          </Field>
          <div className="flex min-h-12 items-center gap-3">
            <Switch
              id="var-active"
              checked={editing.isActive}
              onCheckedChange={(v) => set({ isActive: v })}
            />
            <label htmlFor="var-active" className="text-sm font-medium">
              {a.variables.activeLabel}
            </label>
          </div>
        </FormDialog>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Classes and rules
// ---------------------------------------------------------------------------------------------

type ClassDraft = {
  code: string;
  isNew: boolean;
  label: string;
  rank: string;
  isDefault: boolean;
  isActive: boolean;
};

type CondDraft = { variable: string; op: ConditionOp; raw: string };
type RuleDraft = {
  classCode: string;
  ruleId: string | null;
  name: string;
  match: 'ALL' | 'ANY';
  isActive: boolean;
  conditions: CondDraft[];
};

function describeCondition(c: ClassRuleBody['conditions'][number], variables: StoreVariableDto[]) {
  const v = variables.find((x) => x.key === c.variable);
  const value = Array.isArray(c.value) ? c.value.join(', ') : showValue(c.value, v?.unit);
  return `${v?.label ?? c.variable} ${OP_LABEL[c.op]} ${value}`;
}

/** What a change of rules would do: how many stores change class, and which. */
function ImpactPanel({ impact }: { impact: PreviewDto }) {
  const codes = [...new Set([...Object.keys(impact.before), ...Object.keys(impact.after)])].sort();
  return (
    <section
      aria-label={a.classes.impact.title}
      className="grid gap-2 rounded-2xl bg-secondary/60 p-3 text-sm"
    >
      <h3 className="font-bold">{a.classes.impact.title}</h3>
      <p>
        {impact.changed === 0
          ? a.classes.impact.none
          : fill(a.classes.impact.some, { n: impact.changed, total: impact.total })}
      </p>
      <ul className="flex flex-wrap gap-2">
        {codes.map((code) => (
          <li
            key={code}
            className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1"
          >
            <ClassChip code={code === '-' ? null : code} />
            <span className="num">
              {impact.before[code] ?? 0} <span aria-hidden="true">&rarr;</span>{' '}
              <span className="sr-only">{a.classes.impact.becomes}</span>
              <strong>{impact.after[code] ?? 0}</strong>
            </span>
          </li>
        ))}
      </ul>
      {impact.stores.length > 0 ? (
        <ul className="grid max-h-40 gap-1 overflow-y-auto text-xs">
          {impact.stores.slice(0, 40).map((row) => (
            <li key={row.outletId}>
              <span className="font-medium">{row.outletName}</span> ({row.regionName}):{' '}
              {row.from ?? '-'} &rarr; {row.to ?? '-'}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function ClassesTab() {
  const { toast } = useToast();
  const config = useAsync(() => api<ClassificationConfigDto>('GET', '/classification/config'), []);
  const [classDraft, setClassDraft] = useState<ClassDraft | null>(null);
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const [impact, setImpact] = useState<PreviewDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = config.status === 'ready' ? config.data : null;
  const classes = useMemo(() => [...(data?.classes ?? [])].sort((x, y) => y.rank - x.rank), [data]);
  const variables = data?.variables ?? [];

  async function saveClass() {
    if (!classDraft) return;
    const body: StoreClassBody = {
      code: classDraft.code.trim(),
      label: classDraft.label.trim(),
      rank: Math.max(0, Math.round(Number(classDraft.rank) || 0)),
      isDefault: classDraft.isDefault,
      isActive: classDraft.isActive,
    };
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/classification/classes', { body });
      toast({ tone: 'success', title: a.classes.saved });
      setClassDraft(null);
      config.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  /** The rule as the form describes it, or null (with the reason shown) when it is not complete. */
  function buildRuleBody(): ClassRuleBody | null {
    if (!ruleDraft) return null;
    const conditions: ClassRuleBody['conditions'] = [];
    for (const c of ruleDraft.conditions) {
      const variable = variables.find((v) => v.key === c.variable);
      if (!variable || c.raw.trim() === '') {
        setError(a.classes.rule.incomplete);
        return null;
      }
      conditions.push(conditionFrom(c, variable));
    }
    if (conditions.length === 0) {
      setError(a.classes.rule.needOne);
      return null;
    }
    return {
      name: ruleDraft.name.trim(),
      match: ruleDraft.match,
      conditions,
      isActive: ruleDraft.isActive,
    };
  }

  /** Step one: what the rule would do to the classes of the stores, nothing is saved. */
  async function previewRule() {
    if (!ruleDraft) return;
    const body = buildRuleBody();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      setImpact(
        await api<PreviewDto>('POST', '/classification/preview', {
          body: {
            kind: 'rule',
            classCode: ruleDraft.classCode,
            ruleId: ruleDraft.ruleId,
            rule: body,
          },
        }),
      );
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  /** Step two: save the rule. */
  async function saveRule() {
    if (!ruleDraft) return;
    const body = buildRuleBody();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      if (ruleDraft.ruleId) {
        await api(
          'PUT',
          `/classification/classes/${ruleDraft.classCode}/rules/${ruleDraft.ruleId}`,
          {
            body,
          },
        );
      } else {
        await api('POST', `/classification/classes/${ruleDraft.classCode}/rules`, { body });
      }
      toast({ tone: 'success', title: a.classes.rule.saved });
      setRuleDraft(null);
      setImpact(null);
      config.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const openRule = (storeClass: StoreClassDto, rule?: StoreClassDto['rules'][number]) => {
    setError(null);
    setImpact(null);
    setRuleDraft({
      classCode: storeClass.code,
      ruleId: rule?.id ?? null,
      name: rule?.name ?? '',
      match: rule?.match ?? 'ALL',
      isActive: rule?.isActive ?? true,
      conditions: rule
        ? rule.conditions.map((c) => ({
            variable: c.variable,
            op: c.op,
            raw: Array.isArray(c.value) ? c.value.join(', ') : String(c.value),
          }))
        : [{ variable: '', op: 'gte', raw: '' }],
    });
  };

  const setClass = (patch: Partial<ClassDraft>) =>
    setClassDraft((d) => (d ? { ...d, ...patch } : d));
  // any change to the rule makes an earlier look at its effect out of date
  const setRule = (patch: Partial<RuleDraft>) => {
    setImpact(null);
    setRuleDraft((d) => (d ? { ...d, ...patch } : d));
  };
  const setCond = (index: number, patch: Partial<CondDraft>) => {
    setImpact(null);
    setRuleDraft((d) =>
      d
        ? { ...d, conditions: d.conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)) }
        : d,
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid max-w-2xl gap-1">
          <p className="text-sm text-muted-foreground">{a.classes.hint}</p>
          <p className="text-xs text-muted-foreground">{a.classes.example}</p>
        </div>
        <Button
          onClick={() => {
            setError(null);
            setClassDraft({
              code: '',
              isNew: true,
              label: '',
              rank: String((classes[0]?.rank ?? 0) + 10),
              isDefault: false,
              isActive: true,
            });
          }}
        >
          <Plus aria-hidden="true" />
          {a.classes.add}
        </Button>
      </div>

      <Panel
        title={a.tabs.classes}
        status={config.status}
        onRetry={config.reload}
        errorTitle={a.classes.loadFailed}
        skeleton="list"
      >
        <div className="grid gap-4">
          {classes.map((storeClass) => (
            <section
              key={storeClass.code}
              className={cn(
                'grid gap-3 rounded-2xl bg-muted/50 p-4',
                !storeClass.isActive && 'opacity-60',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ClassChip code={storeClass.code} />
                  <h3 className="text-base">{storeClass.label}</h3>
                  <span className="num text-xs text-muted-foreground">
                    {fill(a.classes.rank, { rank: storeClass.rank })}
                  </span>
                  {storeClass.isDefault ? (
                    <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-bold text-info">
                      {a.classes.defaultBadge}
                    </span>
                  ) : null}
                  {!storeClass.isActive ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                      {a.classes.inactive}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setError(null);
                      setClassDraft({
                        code: storeClass.code,
                        isNew: false,
                        label: storeClass.label,
                        rank: String(storeClass.rank),
                        isDefault: storeClass.isDefault,
                        isActive: storeClass.isActive,
                      });
                    }}
                  >
                    {t.common.edit}
                  </Button>
                  <Button size="sm" onClick={() => openRule(storeClass)}>
                    <Plus aria-hidden="true" />
                    {a.classes.addRule}
                  </Button>
                </div>
              </div>
              {storeClass.rules.length === 0 ? (
                <p className="text-sm text-muted-foreground">{a.classes.noRules}</p>
              ) : (
                <ul className="grid gap-2">
                  {storeClass.rules.map((rule) => (
                    <li
                      key={rule.id}
                      className={cn(
                        'grid gap-1.5 rounded-xl bg-card p-3 clay-flat',
                        !rule.isActive && 'opacity-60',
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold">
                          {rule.name}{' '}
                          <span className="text-xs font-medium text-muted-foreground">
                            ({rule.match === 'ALL' ? a.classes.matchAll : a.classes.matchAny})
                          </span>
                        </p>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openRule(storeClass, rule)}
                        >
                          {a.classes.editRule}
                        </Button>
                      </div>
                      <ul className="grid gap-0.5 text-sm text-muted-foreground">
                        {rule.conditions.map((c) => (
                          <li key={`${c.variable}:${c.op}:${String(c.value)}`}>
                            {describeCondition(c, variables)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </Panel>

      {classDraft ? (
        <FormDialog
          title={classDraft.isNew ? a.classes.dialogAdd : a.classes.dialogEdit}
          busy={busy}
          error={error}
          submitLabel={a.classes.save}
          cancelLabel={a.classes.cancel}
          onClose={() => setClassDraft(null)}
          onSubmit={() => void saveClass()}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={a.classes.code} hint={a.classes.codeHint}>
              <Input
                value={classDraft.code}
                onChange={(e) => setClass({ code: e.target.value.toUpperCase() })}
                maxLength={4}
                disabled={!classDraft.isNew}
                required
              />
            </Field>
            <Field label={a.classes.label}>
              <Input
                value={classDraft.label}
                onChange={(e) => setClass({ label: e.target.value })}
                maxLength={60}
                required
              />
            </Field>
          </div>
          <Field label={a.classes.rankLabel} hint={a.classes.rankHint}>
            <Input
              type="number"
              inputMode="numeric"
              className="num max-w-32"
              min={0}
              value={classDraft.rank}
              onChange={(e) => setClass({ rank: e.target.value })}
            />
          </Field>
          <div className="grid gap-1">
            <div className="flex min-h-12 items-center gap-3">
              <Switch
                id="class-default"
                checked={classDraft.isDefault}
                onCheckedChange={(v) => setClass({ isDefault: v })}
              />
              <label htmlFor="class-default" className="text-sm font-medium">
                {a.classes.isDefault}
              </label>
            </div>
            <p className="text-xs text-muted-foreground">{a.classes.isDefaultHint}</p>
          </div>
          <div className="flex min-h-12 items-center gap-3">
            <Switch
              id="class-active"
              checked={classDraft.isActive}
              onCheckedChange={(v) => setClass({ isActive: v })}
            />
            <label htmlFor="class-active" className="text-sm font-medium">
              {a.classes.activeLabel}
            </label>
          </div>
        </FormDialog>
      ) : null}

      {ruleDraft ? (
        <FormDialog
          title={fill(ruleDraft.ruleId ? a.classes.rule.dialogEdit : a.classes.rule.dialogAdd, {
            cls: ruleDraft.classCode,
          })}
          busy={busy}
          error={error}
          submitLabel={impact ? a.classes.rule.save : a.classes.rule.check}
          cancelLabel={a.classes.cancel}
          onClose={() => {
            setRuleDraft(null);
            setImpact(null);
          }}
          onSubmit={() => void (impact ? saveRule() : previewRule())}
          wide
        >
          <Field label={a.classes.rule.name}>
            <Input
              value={ruleDraft.name}
              onChange={(e) => setRule({ name: e.target.value })}
              maxLength={80}
              required
            />
          </Field>
          <Segmented<'ALL' | 'ANY'>
            label={a.classes.rule.match}
            value={ruleDraft.match}
            onChange={(match) => setRule({ match })}
            options={[
              { value: 'ALL', label: a.classes.matchAll },
              { value: 'ANY', label: a.classes.matchAny },
            ]}
          />
          <div className="grid gap-3">
            <p className="text-sm font-bold">{a.classes.rule.conditions}</p>
            {ruleDraft.conditions.map((c, index) => {
              const variable = variables.find((v) => v.key === c.variable);
              const ops = variable ? opsFor(variable.kind) : (['gte'] as ConditionOp[]);
              return (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: the rows have no identity of their own while being edited
                  key={index}
                  className="grid gap-2 rounded-2xl bg-muted/60 p-3 sm:grid-cols-[1fr_9rem_1fr_auto] sm:items-end"
                >
                  <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                    {a.classes.rule.variable}
                    <NativeSelect
                      value={c.variable}
                      onChange={(e) => {
                        const next = variables.find((v) => v.key === e.target.value);
                        const nextOps = next ? opsFor(next.kind) : [];
                        setCond(index, {
                          variable: e.target.value,
                          op: nextOps.includes(c.op) ? c.op : (nextOps[0] ?? 'eq'),
                          raw: '',
                        });
                      }}
                    >
                      <option value="">{t.common.choose}</option>
                      {variables
                        .filter((v) => v.isActive)
                        .map((v) => (
                          <option key={v.key} value={v.key}>
                            {v.label}
                          </option>
                        ))}
                    </NativeSelect>
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                    {a.classes.rule.op}
                    <NativeSelect
                      value={c.op}
                      onChange={(e) => setCond(index, { op: e.target.value as ConditionOp })}
                    >
                      {ops.map((op) => (
                        <option key={op} value={op}>
                          {OP_LABEL[op]}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  <ConditionValueInput
                    variable={variable}
                    op={c.op}
                    raw={c.raw}
                    onChange={(raw) => setCond(index, { raw })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={a.classes.rule.removeCondition}
                    disabled={ruleDraft.conditions.length === 1}
                    onClick={() =>
                      setRule({ conditions: ruleDraft.conditions.filter((_, i) => i !== index) })
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() =>
                setRule({
                  conditions: [...ruleDraft.conditions, { variable: '', op: 'gte', raw: '' }],
                })
              }
            >
              <Plus aria-hidden="true" />
              {a.classes.rule.addCondition}
            </Button>
          </div>
          <div className="flex min-h-12 items-center gap-3">
            <Switch
              id="rule-active"
              checked={ruleDraft.isActive}
              onCheckedChange={(v) => setRule({ isActive: v })}
            />
            <label htmlFor="rule-active" className="text-sm font-medium">
              {a.classes.rule.activeLabel}
            </label>
          </div>
          {impact ? <ImpactPanel impact={impact} /> : null}
        </FormDialog>
      ) : null}
    </div>
  );
}

/** The raw text of a condition becomes the typed value the server wants. */
function conditionFrom(
  c: CondDraft,
  variable: StoreVariableDto,
): ClassRuleBody['conditions'][number] {
  const text = c.raw.trim();
  if (c.op === 'in') {
    return {
      variable: c.variable,
      op: c.op,
      value: text
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    };
  }
  if (variable.kind === 'NUMBER') return { variable: c.variable, op: c.op, value: Number(text) };
  if (variable.kind === 'BOOLEAN')
    return { variable: c.variable, op: c.op, value: text === 'true' };
  return { variable: c.variable, op: c.op, value: text };
}

function ConditionValueInput({
  variable,
  op,
  raw,
  onChange,
}: {
  variable: StoreVariableDto | undefined;
  op: ConditionOp;
  raw: string;
  onChange: (raw: string) => void;
}) {
  const label = op === 'in' ? a.classes.rule.valueList : a.classes.rule.value;
  if (variable?.kind === 'BOOLEAN') {
    return (
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {label}
        <NativeSelect value={raw} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t.common.choose}</option>
          <option value="true">{a.classes.rule.yes}</option>
          <option value="false">{a.classes.rule.no}</option>
        </NativeSelect>
      </label>
    );
  }
  if (variable?.kind === 'CHOICE' && op !== 'in') {
    return (
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {label}
        <NativeSelect value={raw} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t.common.choose}</option>
          {variable.choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </NativeSelect>
      </label>
    );
  }
  return (
    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <Input
        value={raw}
        onChange={(e) => onChange(e.target.value)}
        {...(variable?.kind === 'NUMBER' && op !== 'in'
          ? { type: 'number', inputMode: 'decimal' as const, className: 'num' }
          : { type: 'text', maxLength: 200 })}
      />
      {variable?.unit ? <span className="font-normal">{variable.unit}</span> : null}
    </label>
  );
}

// ---------------------------------------------------------------------------------------------
// Manual values
// ---------------------------------------------------------------------------------------------
