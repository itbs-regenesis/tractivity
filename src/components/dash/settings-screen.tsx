'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useId, useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { useLeaveGuard } from '@/components/feedback/use-discard-guard';
import { PageHeader } from '@/components/layout/page-header';
import { FieldRow, Section } from '@/components/layout/section';
import { ErrorState } from '@/components/states/error-state';
import { FormSkeleton } from '@/components/states/skeletons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SETTING_SPECS, type SettingKey, SUPERADMIN_ONLY_SETTINGS } from '@/domain/settings';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { SettingsDto } from '@/lib/api-schemas';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';

const GROUPS: Array<{ key: keyof typeof t.dash.settings.groups; keys: SettingKey[] }> = [
  { key: 'status', keys: ['status_red_below', 'status_green_from'] },
  { key: 'limits', keys: ['max_stock_qty', 'max_sale_item_qty', 'cancel_window_minutes'] },
  { key: 'stock', keys: ['low_stock_units', 'stock_visit_stale_days'] },
  { key: 'security', keys: ['session_idle_minutes', 'session_absolute_hours'] },
  { key: 'guardian', keys: ['guardian_match_margin'] },
  {
    key: 'anomalies',
    keys: [
      'late_sync_minutes',
      'burst_count',
      'burst_window_seconds',
      'hours_start',
      'hours_end',
      'outlier_sd',
    ],
  },
];

function Form({
  initial,
  onSaved,
  isSuperadmin,
}: {
  initial: SettingsDto;
  onSaved: (s: SettingsDto) => void;
  isSuperadmin: boolean;
}) {
  // the session limits are the Superadmin's alone: a Manager does not see them
  const groups = GROUPS.filter(
    (group) => isSuperadmin || !group.keys.some((key) => SUPERADMIN_ONLY_SETTINGS.includes(key)),
  );
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  const baseId = useId();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const changed = Object.entries(values).some(([key, raw]) => String(initial[key]) !== raw);
  useLeaveGuard(
    changed,
    useCallback((href: string) => router.push(href), [router]),
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed) return;
    const ok = await confirm({
      title: t.confirm.settings.saveTitle,
      body: t.confirm.settings.saveBody,
      confirmLabel: t.confirm.settings.saveConfirm,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const body: Record<string, number | string> = {};
      for (const [key, raw] of Object.entries(values)) {
        const spec = SETTING_SPECS[key as SettingKey];
        if (String(initial[key]) === raw) continue;
        body[key] = spec.kind === 'clock' ? raw : Number(raw);
      }
      if (Object.keys(body).length > 0)
        onSaved(await api<SettingsDto>('PATCH', '/settings', { body }));
      setSaved(true);
      toast({ tone: 'success', title: t.dash.settings.saved });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-6">
      {groups.map((group) => (
        <Section
          key={group.key}
          id={`${baseId}-${group.key}`}
          title={t.dash.settings.groups[group.key]}
        >
          {group.keys.map((key) => {
            const spec = SETTING_SPECS[key];
            const hint = (t.dash.settings.hints as Record<string, string>)[key];
            const fieldId = `${baseId}-${key}`;
            return (
              <FieldRow
                key={key}
                htmlFor={fieldId}
                label={t.dash.settings.labels[key]}
                hint={
                  <>
                    {hint ? <span className="block">{hint}</span> : null}
                    <span className="block">
                      {fill(t.dash.settings.default, { value: String(spec.default) })}
                    </span>
                  </>
                }
              >
                <Input
                  id={fieldId}
                  type={spec.kind === 'clock' ? 'time' : 'number'}
                  inputMode={spec.kind === 'number' ? 'decimal' : undefined}
                  step={spec.kind === 'number' ? '0.1' : undefined}
                  value={values[key] ?? ''}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                />
              </FieldRow>
            );
          })}
        </Section>
      ))}
      {error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">
          {t.dash.settings.saved}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={!changed}>
          {t.dash.settings.save}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            const ok = await confirm({
              title: t.confirm.settings.resetTitle,
              body: t.confirm.settings.resetBody,
              confirmLabel: t.confirm.settings.resetConfirm,
              tone: 'danger',
            });
            if (!ok) return;
            setValues(
              Object.fromEntries(
                Object.entries(SETTING_SPECS).map(([k, s]) =>
                  !isSuperadmin && SUPERADMIN_ONLY_SETTINGS.includes(k as SettingKey)
                    ? [k, String(initial[k])]
                    : [k, String(s.default)],
                ),
              ),
            );
          }}
        >
          {t.dash.settings.reset}
        </Button>
      </div>
    </form>
  );
}

export function SettingsScreen({ isSuperadmin }: { isSuperadmin: boolean }) {
  const settings = useAsync(() => api<SettingsDto>('GET', '/settings'), []);
  const [version, setVersion] = useState(0);
  return (
    <div className="grid gap-6">
      <PageHeader title={t.dash.settings.title} description={t.dash.settings.hint} />
      {settings.status === 'loading' ? <FormSkeleton fields={6} className="max-w-3xl" /> : null}
      {settings.status === 'error' ? (
        <ErrorState title={t.dash.settings.loadFailed} onRetry={settings.reload} />
      ) : null}
      {settings.status === 'ready' ? (
        <Form
          key={version}
          initial={settings.data}
          isSuperadmin={isSuperadmin}
          onSaved={() => {
            setVersion((v) => v + 1);
            settings.reload();
          }}
        />
      ) : null}
    </div>
  );
}
