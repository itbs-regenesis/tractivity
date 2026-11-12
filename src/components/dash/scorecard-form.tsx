'use client';

import { Camera, ImagePlus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Segmented } from '@/components/ui/segmented';
import { Textarea } from '@/components/ui/textarea';
import {
  MAX_PHOTO_BYTES,
  PHOTO_MIME_TYPES,
  type ScorecardAnswers,
  scoreScorecard,
  validateScorecard,
} from '@/domain/scorecard';
import { api, apiForm } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto } from '@/lib/api-schemas';
import type { ScorecardDetailDto, ScorecardFieldDto } from '@/lib/api-schemas-store';
import { newClientUuid } from '@/lib/client-uuid';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { prepareImage } from '@/lib/image-compress';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { Panel } from './panels';

const f = t.admin.scorecard.form;

type PhotoItem = { id: string; file: File; url: string };

/** The answers as the form holds them while it is filled in. */
type Draft = {
  answers: Record<string, string | number | Record<string, string> | null>;
  photos: Record<string, PhotoItem[]>;
};

function bySection(fields: readonly ScorecardFieldDto[]) {
  const groups: Array<{ section: string; fields: ScorecardFieldDto[] }> = [];
  for (const field of [...fields].sort((x, y) => x.sortOrder - y.sortOrder)) {
    const last = groups.at(-1);
    if (last && last.section === field.section) last.fields.push(field);
    else groups.push({ section: field.section, fields: [field] });
  }
  return groups;
}

export function ScorecardForm() {
  const router = useRouter();
  const { toast } = useToast();
  const clientUuid = useRef(newClientUuid());
  const fieldsState = useAsync(
    () => api<{ items: ScorecardFieldDto[] }>('GET', '/scorecard-fields'),
    [],
  );
  const outletsState = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );
  const [outletId, setOutletId] = useState('');
  const [draft, setDraft] = useState<Draft>({ answers: {}, photos: {} });
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [photoNote, setPhotoNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // object URLs of the previews are released when the form goes away
  const urls = useRef<Set<string>>(new Set());
  useEffect(() => {
    const held = urls.current;
    return () => {
      for (const url of held) URL.revokeObjectURL(url);
    };
  }, []);

  const fields = fieldsState.status === 'ready' ? fieldsState.data.items : [];
  const outlets =
    outletsState.status === 'ready' ? outletsState.data.items.filter((o) => o.isActive) : [];
  const groups = useMemo(() => bySection(fields), [fields]);
  const photoCounts = useMemo(
    () => Object.fromEntries(Object.entries(draft.photos).map(([key, list]) => [key, list.length])),
    [draft.photos],
  );
  const score = useMemo(() => scoreScorecard(fields, draft.answers), [fields, draft.answers]);

  function setAnswer(key: string, value: Draft['answers'][string]) {
    setDraft((d) => ({ ...d, answers: { ...d.answers, [key]: value } }));
    setIssues((i) => {
      if (!(key in i)) return i;
      const { [key]: _removed, ...rest } = i;
      return rest;
    });
  }

  async function addPhotos(field: ScorecardFieldDto, picked: FileList | null) {
    if (!picked || picked.length === 0) return;
    const max = field.options.maxFiles ?? 1;
    const current = draft.photos[field.key] ?? [];
    const room = max - current.length;
    const notes: string[] = [];
    const accepted: PhotoItem[] = [];
    setPreparing(field.key);
    try {
      for (const original of Array.from(picked)) {
        if (accepted.length >= room && max > 1) {
          notes.push(fill(f.photoTooMany, { n: max }));
          break;
        }
        if (!(PHOTO_MIME_TYPES as readonly string[]).includes(original.type)) {
          notes.push(fill(f.photoNotImage, { name: original.name }));
          continue;
        }
        const file = await prepareImage(original);
        if (file.size > MAX_PHOTO_BYTES) {
          notes.push(fill(f.photoTooBig, { name: original.name }));
          continue;
        }
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        accepted.push({ id: newClientUuid(), file, url });
      }
    } finally {
      setPreparing(null);
    }
    setPhotoNote((n) => ({ ...n, [field.key]: notes.join(' ') }));
    if (accepted.length === 0) return;
    setDraft((d) => {
      const existing = d.photos[field.key] ?? [];
      // a single photo question replaces its picture; a multiple one adds up to the limit
      const next = max === 1 ? accepted.slice(0, 1) : [...existing, ...accepted].slice(0, max);
      return { ...d, photos: { ...d.photos, [field.key]: next } };
    });
    setIssues((i) => {
      const { [field.key]: _removed, ...rest } = i;
      return rest;
    });
  }

  function removePhoto(key: string, id: string) {
    setDraft((d) => ({
      ...d,
      photos: { ...d.photos, [key]: (d.photos[key] ?? []).filter((p) => p.id !== id) },
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    if (!outletId) {
      setFormError(f.pickStore);
      return;
    }
    const found = validateScorecard(fields, draft.answers, photoCounts);
    if (found.length > 0) {
      const map: Record<string, string> = {};
      for (const issue of found) {
        const key = issue.path.split('.')[0] ?? issue.path;
        map[key] =
          issue.message === 'required'
            ? (t.validation.required ?? f.missing)
            : (t.validation[issue.message] ?? t.validation.invalid ?? f.missing);
      }
      setIssues(map);
      setFormError(f.missing);
      document.getElementById(`q-${Object.keys(map)[0]}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return;
    }
    const answers: ScorecardAnswers = {};
    for (const field of fields) {
      if (!field.isActive || field.kind === 'PHOTO') continue;
      const value = draft.answers[field.key];
      if (value !== undefined && value !== '') answers[field.key] = value;
    }
    const form = new FormData();
    form.set(
      'data',
      JSON.stringify({
        clientUuid: clientUuid.current,
        outletId,
        clientTime: new Date().toISOString(),
        answers,
      }),
    );
    for (const [key, list] of Object.entries(draft.photos)) {
      for (const item of list) form.append(`photo:${key}`, item.file, item.file.name);
    }
    setBusy(true);
    try {
      const saved = await apiForm<ScorecardDetailDto>('/scorecards', form);
      toast({ tone: 'success', title: f.saved });
      router.push(`/dasbor/scorecard/${saved.id}`);
    } catch (e) {
      setFormError(describeError(e));
      setBusy(false);
    }
  }

  const loading =
    fieldsState.status === 'loading' || outletsState.status === 'loading' ? 'loading' : null;
  const failed = fieldsState.status === 'error' || outletsState.status === 'error';

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title={f.title} description={f.subtitle} />
      <Panel
        title={f.formTitle}
        status={failed ? 'error' : (loading ?? 'ready')}
        onRetry={() => {
          fieldsState.reload();
          outletsState.reload();
        }}
        errorTitle={t.admin.scorecard.loadFailed}
        skeleton="list"
      >
        <form onSubmit={submit} className="grid gap-6" noValidate>
          <label className="grid gap-1.5 text-sm font-bold">
            {f.store}
            <NativeSelect
              value={outletId}
              onChange={(e) => {
                setOutletId(e.target.value);
                setFormError(null);
              }}
              placeholder={f.storePlaceholder}
            >
              <option value="">{f.storePlaceholder}</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.regionName})
                </option>
              ))}
            </NativeSelect>
          </label>

          {groups.map((group) => (
            <section key={group.section} className="grid gap-5 rounded-2xl bg-secondary/30 p-4">
              <h2 className="text-base">{group.section}</h2>
              {group.fields.map((field) => (
                <QuestionView
                  key={field.key}
                  field={field}
                  value={draft.answers[field.key] ?? null}
                  photos={draft.photos[field.key] ?? []}
                  error={issues[field.key]}
                  note={photoNote[field.key]}
                  preparing={preparing === field.key}
                  onAnswer={(value) => setAnswer(field.key, value)}
                  onPickPhotos={(list) => void addPhotos(field, list)}
                  onRemovePhoto={(id) => removePhoto(field.key, id)}
                />
              ))}
            </section>
          ))}

          <div className="sticky bottom-[var(--bottom-ui)] z-10 grid gap-2 rounded-2xl bg-card p-4 clay-flat lg:bottom-4">
            {formError ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {formError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {f.scoreSoFar}:{' '}
                <span className="num font-bold text-foreground">
                  {score.total === 0 ? '-' : `${score.yes}/${score.total}`}
                </span>
              </p>
              <Button type="submit" loading={busy} disabled={fields.length === 0}>
                {busy ? f.saving : f.submit}
              </Button>
            </div>
          </div>
        </form>
      </Panel>
    </div>
  );
}

function QuestionView({
  field,
  value,
  photos,
  error,
  note,
  preparing,
  onAnswer,
  onPickPhotos,
  onRemovePhoto,
}: {
  field: ScorecardFieldDto;
  value: Draft['answers'][string];
  photos: PhotoItem[];
  error: string | undefined;
  note: string | undefined;
  preparing: boolean;
  onAnswer: (value: Draft['answers'][string]) => void;
  onPickPhotos: (files: FileList | null) => void;
  onRemovePhoto: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const max = field.options.maxFiles ?? 1;
  const labelId = `q-${field.key}`;

  return (
    <div id={labelId} className="grid scroll-mt-24 gap-2">
      <div className="grid gap-0.5">
        <p className="text-sm font-bold" id={`${labelId}-label`}>
          {field.label}
          {field.required ? <span className="text-danger"> *</span> : null}
        </p>
        {field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : null}
      </div>

      {field.kind === 'YESNO' ? (
        <Segmented<'YA' | 'TIDAK' | ''>
          label={field.label}
          value={(value === 'YA' || value === 'TIDAK' ? value : '') as 'YA' | 'TIDAK' | ''}
          onChange={(next) => onAnswer(next === '' ? null : next)}
          options={[
            { value: 'YA', label: f.yes },
            { value: 'TIDAK', label: f.no },
          ]}
        />
      ) : null}

      {field.kind === 'TEXT' ? (
        <Textarea
          aria-labelledby={`${labelId}-label`}
          value={typeof value === 'string' ? value : ''}
          maxLength={field.options.maxLength ?? 1000}
          onChange={(e) => onAnswer(e.target.value)}
          rows={3}
        />
      ) : null}

      {field.kind === 'NUMBER' ? (
        <div className="flex items-center gap-3">
          <Input
            aria-labelledby={`${labelId}-label`}
            className="num max-w-40"
            type="number"
            inputMode="numeric"
            min={field.options.min ?? 0}
            max={field.options.max ?? 1_000_000}
            value={typeof value === 'number' ? value : ''}
            onChange={(e) => onAnswer(e.target.value === '' ? null : Number(e.target.value))}
          />
          {field.options.unit ? (
            <span className="text-sm text-muted-foreground">{field.options.unit}</span>
          ) : null}
        </div>
      ) : null}

      {field.kind === 'MATRIX' ? (
        <div className="grid gap-2">
          {(field.options.rows ?? []).map((row) => {
            const picked = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
            return (
              <div key={row} className="grid items-center gap-2 sm:grid-cols-[10rem_1fr]">
                <span className="text-sm font-medium">{row}</span>
                <NativeSelect
                  aria-label={`${field.label}: ${row}`}
                  value={picked[row] ?? ''}
                  onChange={(e) => {
                    const next = { ...picked };
                    if (e.target.value === '') delete next[row];
                    else next[row] = e.target.value;
                    onAnswer(Object.keys(next).length === 0 ? null : next);
                  }}
                  placeholder={f.choose}
                >
                  <option value="">{f.choose}</option>
                  {(field.options.choices ?? []).map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            );
          })}
        </div>
      ) : null}

      {field.kind === 'PHOTO' ? (
        <div className="grid gap-3">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple={max > 1}
            className="sr-only"
            aria-labelledby={`${labelId}-label`}
            tabIndex={-1}
            onChange={(e) => {
              onPickPhotos(e.target.files);
              e.target.value = '';
            }}
          />
          {photos.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {photos.map((photo) => (
                <li key={photo.id} className="relative overflow-hidden rounded-2xl bg-muted">
                  {/* a local preview of the chosen file; there is nothing for next/image to optimise */}
                  {/* biome-ignore lint/performance/noImgElement: blob URL preview */}
                  <img
                    src={photo.url}
                    alt={photo.file.name}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onRemovePhoto(photo.id)}
                    aria-label={`${f.removePhoto}: ${photo.file.name}`}
                    className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full bg-card/90 text-foreground shadow-md transition-transform duration-150 hover:scale-105"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {photos.length < max || max === 1 ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                loading={preparing}
                onClick={() => inputRef.current?.click()}
              >
                {photos.length > 0 && max === 1 ? (
                  <Camera aria-hidden="true" />
                ) : (
                  <ImagePlus aria-hidden="true" />
                )}
                {preparing
                  ? f.photoPreparing
                  : photos.length > 0 && max === 1
                    ? f.replacePhoto
                    : f.addPhoto}
              </Button>
              <span className="text-xs text-muted-foreground">
                {max === 1 ? f.photoLimitOne : fill(f.photoLimit, { n: max })}
              </span>
            </div>
          ) : null}
          {note ? <p className="text-xs text-danger">{note}</p> : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className={cn('text-xs font-medium text-danger')}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
