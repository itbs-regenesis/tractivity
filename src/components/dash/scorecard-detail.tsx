'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { ScorecardDetailDto, ScorecardFieldDto } from '@/lib/api-schemas-store';
import { formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { Panel } from './panels';
import { ScoreBadge } from './scorecard-screen';

const a = t.admin.scorecard;

function AnswerView({ field, card }: { field: ScorecardFieldDto; card: ScorecardDetailDto }) {
  const value = card.answers[field.key];
  const none = <span className="text-muted-foreground">{a.detail.noAnswer}</span>;
  if (field.kind === 'YESNO') {
    if (value !== 'YA' && value !== 'TIDAK') return none;
    return (
      <span
        className={cn(
          'inline-flex rounded-full px-3 py-0.5 text-xs font-bold',
          value === 'YA' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
        )}
      >
        {value === 'YA' ? a.form.yes : a.form.no}
      </span>
    );
  }
  if (field.kind === 'PHOTO') {
    const photos = card.photos.filter((p) => p.fieldKey === field.key);
    if (photos.length === 0) return none;
    return (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo) => (
          <li key={photo.id}>
            <a
              href={`/api/v1/scorecards/photos/${photo.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group block overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              aria-label={`${a.detail.openPhoto}: ${photo.fileName}`}
            >
              {/* the picture is served by this app after a sign in check: next/image would not help */}
              {/* biome-ignore lint/performance/noImgElement: authenticated image from the API */}
              <img
                src={`/api/v1/scorecards/photos/${photo.id}`}
                alt={photo.fileName}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </a>
          </li>
        ))}
      </ul>
    );
  }
  if (field.kind === 'MATRIX') {
    if (!value || typeof value !== 'object') return none;
    const rows = field.options.rows ?? Object.keys(value);
    return (
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2"
          >
            <dt className="font-medium">{row}</dt>
            <dd className="num">{(value as Record<string, string>)[row] ?? '-'}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (value === null || value === undefined || value === '') return none;
  return (
    <p className="whitespace-pre-wrap text-sm">
      <span className={field.kind === 'NUMBER' ? 'num font-bold' : undefined}>{String(value)}</span>
      {field.kind === 'NUMBER' && field.options.unit ? ` ${field.options.unit}` : ''}
    </p>
  );
}

export function ScorecardDetail({ id }: { id: string }) {
  const card = useAsync(() => api<ScorecardDetailDto>('GET', `/scorecards/${id}`), [id]);
  const data = card.status === 'ready' ? card.data : null;

  const groups: Array<{ section: string; fields: ScorecardFieldDto[] }> = [];
  if (data) {
    for (const field of [...data.fields].sort((x, y) => x.sortOrder - y.sortOrder)) {
      const last = groups.at(-1);
      if (last && last.section === field.section) last.fields.push(field);
      else groups.push({ section: field.section, fields: [field] });
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader
        title={data ? fill(a.detail.title, { store: data.outletName }) : a.title}
        description={
          data
            ? `${fill(a.detail.visitedBy, { name: data.visitedByName })}. ${fill(a.detail.on, { date: formatBusinessDate(data.businessDate, 'long') })}.`
            : undefined
        }
        note={data?.late ? a.detail.lateNote : undefined}
        actions={
          <Button asChild variant="outline">
            <Link href="/dasbor/scorecard">
              <ArrowLeft aria-hidden="true" />
              {a.detail.back}
            </Link>
          </Button>
        }
      />
      <Panel
        title={a.detail.score}
        status={card.status}
        onRetry={card.reload}
        errorTitle={a.loadFailed}
        skeleton="lines"
      >
        {data ? (
          <div className="grid gap-1">
            <div className="text-lg">
              <ScoreBadge card={data} />
            </div>
            <p className="text-xs text-muted-foreground">{a.detail.snapshotNote}</p>
          </div>
        ) : null}
      </Panel>
      {groups.map((group) => (
        <Panel key={group.section} title={group.section} status="ready">
          <dl className="grid gap-5">
            {group.fields.map((field) => (
              <div key={field.key} className="grid gap-1.5">
                <dt className="text-sm font-bold">{field.label}</dt>
                <dd>{data ? <AnswerView field={field} card={data} /> : null}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      ))}
    </div>
  );
}
