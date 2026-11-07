'use client';

import { FileUp } from 'lucide-react';
import { useId, useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { type BusinessDate, monthOfDate, previousMonth } from '@/domain/dates';
import { type NameKind, normalizeName } from '@/domain/guardian/names';
import { api, apiUpload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto } from '@/lib/api-schemas';
import type {
  MappingDto,
  MatchSummaryDto,
  NameMatchDto,
  ReportDto,
  UploadResultDto,
} from '@/lib/api-schemas-guardian';
import { formatMonth, formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import type { ReportList } from './verify-types';

type Stage =
  | { name: 'idle' }
  | { name: 'map'; upload: UploadResultDto; mapping: MappingDto }
  | { name: 'match'; summary: MatchSummaryDto }
  | { name: 'done'; message: string };

const colLetter = (index: number): string => {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
};

/** A name with the words that differ from the report's name in bold and underlined. */
function Highlighted({
  name,
  distinct,
  kind,
}: {
  name: string;
  distinct: string[];
  kind: NameKind;
}) {
  const marked = new Set(distinct);
  return (
    <span>
      {name.split(' ').map((word, i) => {
        const differs = normalizeName(word, kind)
          .split(' ')
          .some((token) => marked.has(token));
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: the words of one name never reorder
          <span key={i} className={differs ? 'font-bold underline decoration-2' : undefined}>
            {i > 0 ? ' ' : ''}
            {word}
          </span>
        );
      })}
    </span>
  );
}

/** What was left out of the count on purpose, each with its number. */
function SetAside({ summary }: { summary: MatchSummaryDto }) {
  const a = summary.setAside;
  const month = formatMonth(summary.report.month);
  const lines = [
    a.subtotalRows > 0 && fill(t.dash.verify.subtotalSkipped, { n: a.subtotalRows }),
    a.outsideMonthRows > 0 && fill(t.dash.verify.outsideMonth, { n: a.outsideMonthRows, month }),
    a.months.length > 1 &&
      fill(t.dash.verify.moreMonths, { months: a.months.map(formatMonth).join(', '), month }),
    a.returnRows > 0 && fill(t.dash.verify.returnsNetted, { n: a.returnRows }),
    a.filledDown > 0 && fill(t.dash.verify.filledDownRows, { n: a.filledDown }),
  ].filter((line): line is string => typeof line === 'string');
  if (lines.length === 0) return null;
  return (
    <div role="status" className="grid gap-1 rounded-md bg-info-soft px-3 py-2 text-sm text-info">
      <p className="font-semibold">{t.dash.verify.setAsideTitle}</p>
      <ul className="list-disc pl-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function MatchRow({
  match,
  pool,
  reportId,
  onChanged,
}: {
  match: NameMatchDto;
  pool: Array<{ id: string; name: string }>;
  reportId: string;
  onChanged: (summary: MatchSummaryDto) => void;
}) {
  const [choice, setChoice] = useState(match.suggestions[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(targetId: string | null) {
    setBusy(true);
    setError(null);
    try {
      onChanged(
        await api<MatchSummaryDto>('POST', `/guardian/reports/${reportId}/matches`, {
          body: { kind: match.kind, raw: match.raw, targetId },
        }),
      );
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-2 rounded-2xl border border-border bg-card px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{match.raw}</span>
        <span className="num text-xs text-muted-foreground">
          {fill(t.dash.verify.reportRows, { n: match.rows })},{' '}
          {fill(t.dash.verify.qtyTotal, { n: formatNumber(match.qty) })}
        </span>
      </div>
      {match.matched ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{match.targetName}</Badge>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send(null)}>
            {t.dash.verify.leave}
          </Button>
        </div>
      ) : (
        <div className="grid gap-2">
          {match.suggestions.length > 0 ? (
            <div className="grid gap-1.5">
              <p className="text-xs text-muted-foreground">{t.dash.verify.suggestions}</p>
              <ul className="flex flex-wrap gap-2">
                {match.suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setChoice(s.id)}
                      aria-pressed={choice === s.id}
                      className="min-h-10 rounded-full border border-input bg-background px-3 text-left text-xs aria-pressed:border-primary aria-pressed:bg-secondary"
                    >
                      <Highlighted name={s.name} distinct={s.distinct.master} kind={match.kind} />
                      <span className="num ml-2 text-muted-foreground">
                        {Math.round(s.score * 100)}%
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{t.dash.verify.distinctHint}</p>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              aria-label={t.dash.verify.chooseTarget}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              className="h-10 min-w-56 flex-1 text-sm"
            >
              <option value="">{t.dash.verify.chooseTarget}</option>
              {pool.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
            <Button size="sm" disabled={busy || !choice} onClick={() => void send(choice)}>
              {t.dash.verify.confirm}
            </Button>
          </div>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** Import of the monthly Guardian report: upload, map columns, match names, reconcile. Manager only. */
export function GuardianImport({
  today,
  onFinalized,
}: {
  today: BusinessDate;
  onFinalized: () => void;
}) {
  const fileId = useId();
  const { confirm } = useConfirm();
  const [month, setMonth] = useState<string>(previousMonth(monthOfDate(today)));
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<Stage>({ name: 'idle' });
  const [saveAs, setSaveAs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reports = useAsync(() => api<ReportList>('GET', '/guardian/reports'), [stage.name]);
  const outlets = useAsync(
    () =>
      api<{ items: OutletDto[] }>('GET', '/outlets', {
        query: { limit: 100, includeInactive: true },
      }),
    [],
  );
  const products = useAsync(
    () =>
      api<{ items: ProductDto[] }>('GET', '/products', {
        query: { limit: 100, includeInactive: true },
      }),
    [],
  );

  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    try {
      return await work();
    } catch (e) {
      setError(describeError(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!file) return;
    const result = await run(() =>
      apiUpload<UploadResultDto>('/guardian/reports', file, { month }),
    );
    if (result) setStage({ name: 'map', upload: result, mapping: result.suggestion });
  }

  /** The same file read again from another sheet, into the same report. */
  async function readSheetAgain(sheet: string) {
    if (stage.name !== 'map' || !file) return;
    const result = await run(() =>
      apiUpload<UploadResultDto>('/guardian/reports', file, {
        month,
        sheet,
        replace: stage.upload.report.id,
      }),
    );
    if (result) setStage({ name: 'map', upload: result, mapping: result.suggestion });
  }

  async function applyMapping() {
    if (stage.name !== 'map') return;
    const summary = await run(() =>
      api<MatchSummaryDto>('PUT', `/guardian/reports/${stage.upload.report.id}/mapping`, {
        body: { mapping: stage.mapping, ...(saveAs.trim() && { saveTemplateAs: saveAs.trim() }) },
      }),
    );
    if (summary) setStage({ name: 'match', summary });
  }

  async function finalize() {
    if (stage.name !== 'match') return;
    const unmatched = stage.summary.unmatchedRows;
    const ok = await confirm({
      title: fill(t.confirm.guardian.finalizeTitle, {
        month: formatMonth(stage.summary.report.month),
      }),
      body: fill(t.confirm.guardian.finalizeBody, {
        unmatched: unmatched > 0 ? fill(t.confirm.guardian.unmatched, { n: unmatched }) : '',
      }),
      confirmLabel: t.confirm.guardian.finalizeConfirm,
    });
    if (!ok) return;
    const result = await run(() =>
      api<{ report: ReportDto; results: number; ignoredRows: number }>(
        'POST',
        `/guardian/reports/${stage.summary.report.id}/finalize`,
      ),
    );
    if (result) {
      setStage({
        name: 'done',
        message: `${fill(t.dash.verify.finalized, { month: formatMonth(result.report.month) })} ${fill(t.dash.verify.finalizedBody, { results: result.results, ignored: result.ignoredRows })}`,
      });
      onFinalized();
    }
  }

  async function resume(report: ReportDto) {
    if (report.status === 'UPLOADED') {
      const up = await run(() => api<UploadResultDto>('GET', `/guardian/reports/${report.id}`));
      if (up) setStage({ name: 'map', upload: up, mapping: up.suggestion });
    } else if (report.status === 'MAPPED') {
      const summary = await run(() =>
        api<MatchSummaryDto>('GET', `/guardian/reports/${report.id}/matches`),
      );
      if (summary) setStage({ name: 'match', summary });
    }
  }

  const setCol = (key: keyof MappingDto, value: number | null) => {
    if (stage.name === 'map') setStage({ ...stage, mapping: { ...stage.mapping, [key]: value } });
  };

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileUp className="size-5" aria-hidden="true" />
          {t.dash.verify.importTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 px-5">
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        {stage.name === 'idle' || stage.name === 'done' ? (
          <div className="grid gap-4">
            {stage.name === 'done' ? (
              <p
                role="status"
                className="rounded-md bg-success-soft px-3 py-2 text-sm text-success"
              >
                {stage.message}
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground">{t.dash.verify.importHint}</p>
            <div className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                {t.dash.verify.month}
                <Input
                  type="month"
                  value={month}
                  onChange={(e) => e.target.value && setMonth(e.target.value)}
                />
              </label>
              <label
                htmlFor={fileId}
                className="grid gap-1 text-xs font-medium text-muted-foreground"
              >
                {t.dash.verify.chooseFile}
                <Input
                  id={fileId}
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="h-auto py-2"
                />
              </label>
              <Button disabled={busy || !file} onClick={upload}>
                {busy ? t.dash.verify.uploading : t.dash.verify.upload}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t.dash.verify.sample}</p>
            {reports.status === 'ready' && reports.data.items.length > 0 ? (
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold">{t.dash.verify.reports}</h3>
                <ul className="grid gap-1.5">
                  {reports.data.items.slice(0, 8).map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                    >
                      <span>
                        <span className="font-medium">{formatMonth(r.month)}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{r.fileName}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge variant={r.status === 'FINAL' ? 'default' : 'outline'}>
                          {t.dash.verify.reportStatus[r.status]}
                        </Badge>
                        {r.status === 'UPLOADED' || r.status === 'MAPPED' ? (
                          <Button size="sm" variant="outline" onClick={() => void resume(r)}>
                            {t.dash.verify.resume}
                          </Button>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}

        {stage.name === 'map' ? (
          <div className="grid gap-4">
            <h3 className="font-semibold">{t.dash.verify.previewTitle}</h3>
            <p className="text-sm text-muted-foreground">{t.dash.verify.previewHint}</p>
            {stage.upload.pivot ? (
              <div
                role="alert"
                className="grid gap-1 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning"
              >
                <p className="font-semibold">{t.dash.verify.pivotTitle}</p>
                <p>{t.dash.verify.pivotBody}</p>
              </div>
            ) : null}
            {stage.upload.sheets.length > 1 ? (
              <label className="grid max-w-sm gap-1 text-xs font-medium text-muted-foreground">
                {t.dash.verify.sheetPick}
                <NativeSelect
                  value={stage.upload.sheet ?? ''}
                  disabled={busy || !file}
                  onChange={(e) => void readSheetAgain(e.target.value)}
                >
                  {stage.upload.sheets.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </NativeSelect>
                <span className="font-normal">{t.dash.verify.sheetPickHint}</span>
              </label>
            ) : null}
            <ScrollRegion className="max-h-72 rounded-lg border">
              <table className="w-full min-w-max text-xs">
                <thead className="bg-muted/60">
                  <tr>
                    <th className="px-2 py-1 text-left font-medium">#</th>
                    {Array.from({ length: stage.upload.columnCount }, (_, i) => (
                      <th key={colLetter(i)} className="px-2 py-1 text-left font-medium">
                        {colLetter(i)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stage.upload.preview.map((row, r) => (
                    <tr
                      // biome-ignore lint/suspicious/noArrayIndexKey: preview rows are static and have no id
                      key={`${r}-${row.join('|')}`}
                      className={
                        r === stage.mapping.headerRow ? 'bg-secondary font-semibold' : 'border-t'
                      }
                    >
                      <td className="num px-2 py-1 text-muted-foreground">{r + 1}</td>
                      {Array.from({ length: stage.upload.columnCount }, (_, c) => (
                        <td key={colLetter(c)} className="max-w-48 truncate px-2 py-1">
                          {row[c] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
            <div className="grid gap-3 sm:grid-cols-5">
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                {t.dash.verify.headerRow}
                <Input
                  type="number"
                  min={1}
                  value={stage.mapping.headerRow + 1}
                  onChange={(e) => setCol('headerRow', Math.max(0, Number(e.target.value) - 1))}
                />
              </label>
              {(
                [
                  ['outlet', t.dash.verify.colOutlet],
                  ['product', t.dash.verify.colProduct],
                  ['qty', t.dash.verify.colQty],
                  ['date', t.dash.verify.colDate],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="grid gap-1 text-xs font-medium text-muted-foreground">
                  {label}
                  <NativeSelect
                    value={String(stage.mapping[key] ?? -1)}
                    onChange={(e) =>
                      setCol(
                        key,
                        Number(e.target.value) < 0
                          ? key === 'date'
                            ? null
                            : -1
                          : Number(e.target.value),
                      )
                    }
                  >
                    <option value="-1">{key === 'date' ? t.dash.verify.none : '-'}</option>
                    {Array.from({ length: stage.upload.columnCount }, (_, i) => (
                      <option key={colLetter(i)} value={i}>
                        {fill(t.dash.verify.column, { n: colLetter(i) })}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              ))}
            </div>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0"
                checked={stage.mapping.fillDownOutlet === true}
                onChange={(e) =>
                  setStage({
                    ...stage,
                    mapping: { ...stage.mapping, fillDownOutlet: e.target.checked },
                  })
                }
              />
              <span className="grid gap-0.5">
                <span>{t.dash.verify.fillDown}</span>
                <span className="text-xs text-muted-foreground">{t.dash.verify.fillDownHint}</span>
              </span>
            </label>
            {stage.upload.templates.length > 0 ? (
              <label className="grid max-w-sm gap-1 text-xs font-medium text-muted-foreground">
                {t.dash.verify.useTemplate}
                <NativeSelect
                  value=""
                  onChange={(e) => {
                    const template = stage.upload.templates.find((x) => x.id === e.target.value);
                    if (template) setStage({ ...stage, mapping: template.mapping });
                  }}
                >
                  <option value="">-</option>
                  {stage.upload.templates.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            ) : null}
            <label className="grid max-w-sm gap-1 text-xs font-medium text-muted-foreground">
              {t.dash.verify.saveTemplate}
              <Input
                value={saveAs}
                onChange={(e) => setSaveAs(e.target.value)}
                placeholder={t.dash.verify.templateName}
                maxLength={60}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStage({ name: 'idle' })}>
                {t.common.cancel}
              </Button>
              <Button
                disabled={
                  busy ||
                  stage.upload.pivot ||
                  stage.mapping.outlet < 0 ||
                  stage.mapping.product < 0 ||
                  stage.mapping.qty < 0
                }
                onClick={applyMapping}
              >
                {t.dash.verify.continue}
              </Button>
            </div>
          </div>
        ) : null}

        {stage.name === 'match' ? (
          <div className="grid gap-4">
            <h3 className="font-semibold">{t.dash.verify.matchTitle}</h3>
            <p className="text-sm text-muted-foreground">{t.dash.verify.matchHint}</p>
            {stage.summary.issueCount > 0 ? (
              <div className="grid gap-1 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
                <p>{fill(t.dash.verify.skippedRows, { n: stage.summary.issueCount })}</p>
                <ul className="num list-disc pl-5 text-xs">
                  {stage.summary.issues.slice(0, 5).map((issue) => (
                    <li key={`${issue.rowNo}-${issue.reason}`}>
                      {fill(t.dash.master.issueLine, {
                        line: issue.rowNo,
                        field: '-',
                        problem:
                          (t.dash.verify.issueReason as Record<string, string>)[issue.reason] ??
                          issue.reason,
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <SetAside summary={stage.summary} />
            {(
              [
                [
                  'OUTLET',
                  t.dash.verify.outlets,
                  stage.summary.outlets,
                  outlets.status === 'ready' ? outlets.data.items : [],
                ],
                [
                  'PRODUCT',
                  t.dash.verify.products,
                  stage.summary.products,
                  products.status === 'ready' ? products.data.items : [],
                ],
              ] as const
            ).map(([kind, title, matches, pool]) => {
              const open = matches.filter((m) => !m.matched);
              const done = matches.filter((m) => m.matched);
              return (
                <section key={kind} className="grid gap-2">
                  <h4 className="text-sm font-semibold">
                    {title}: {open.length} {t.dash.verify.unmatched.toLowerCase()}, {done.length}{' '}
                    {t.dash.verify.matched.toLowerCase()}
                  </h4>
                  <ul className="grid gap-2">
                    {open.map((m) => (
                      <MatchRow
                        key={`${kind}-${m.raw}`}
                        match={m}
                        pool={pool}
                        reportId={stage.summary.report.id}
                        onChanged={(summary) => setStage({ name: 'match', summary })}
                      />
                    ))}
                  </ul>
                  {done.length > 0 ? (
                    <details>
                      <summary className="cursor-pointer text-sm text-primary-text">
                        {t.dash.verify.matched}
                      </summary>
                      <ul className="mt-2 grid gap-2">
                        {done.map((m) => (
                          <MatchRow
                            key={`${kind}-${m.raw}`}
                            match={m}
                            pool={pool}
                            reportId={stage.summary.report.id}
                            onChanged={(summary) => setStage({ name: 'match', summary })}
                          />
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </section>
              );
            })}
            {stage.summary.unmatchedRows > 0 ? (
              <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
                {fill(t.dash.verify.unmatchedRows, { n: stage.summary.unmatchedRows })}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStage({ name: 'idle' })}>
                {t.common.cancel}
              </Button>
              <Button disabled={busy} onClick={finalize}>
                {busy ? t.dash.verify.finalizing : t.dash.verify.finalize}
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
