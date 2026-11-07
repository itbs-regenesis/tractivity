'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { useLeaveGuard } from '@/components/feedback/use-discard-guard';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { SETTING_SPECS, type SettingKey } from '@/domain/settings';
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
  { key: 'security', keys: ['trusted_device_days'] },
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

function Form({ initial, onSaved }: { initial: SettingsDto; onSaved: (s: SettingsDto) => void }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const router = useRouter();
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
      {GROUPS.map((group) => (
        <fieldset key={group.key} className="grid gap-4 rounded-2xl bg-card clay-flat p-4">
          <legend className="px-1 text-base font-semibold">
            {t.dash.settings.groups[group.key]}
          </legend>
          {group.keys.map((key) => {
            const spec = SETTING_SPECS[key];
            const hint = (t.dash.settings.hints as Record<string, string>)[key];
            return (
              <label
                key={key}
                className="grid gap-1.5 text-sm font-medium sm:grid-cols-[1fr_12rem] sm:items-center"
              >
                <span>
                  {t.dash.settings.labels[key]}
                  {hint ? (
                    <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
                  ) : null}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {fill(t.dash.settings.default, { value: String(spec.default) })}
                  </span>
                </span>
                <Input
                  type={spec.kind === 'clock' ? 'time' : 'number'}
                  inputMode={spec.kind === 'number' ? 'decimal' : undefined}
                  step={spec.kind === 'number' ? '0.1' : undefined}
                  value={values[key] ?? ''}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                />
              </label>
            );
          })}
        </fieldset>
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
        <Button type="submit" disabled={busy}>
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
                Object.entries(SETTING_SPECS).map(([k, s]) => [k, String(s.default)]),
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

export function SettingsScreen() {
  const settings = useAsync(() => api<SettingsDto>('GET', '/settings'), []);
  const [version, setVersion] = useState(0);
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.settings.title}</h1>
        <p className="text-sm text-muted-foreground">{t.dash.settings.hint}</p>
      </header>
      {settings.status === 'loading' ? (
        <Skeleton className="h-64 w-full max-w-3xl rounded-xl" />
      ) : null}
      {settings.status === 'error' ? (
        <ErrorState title={t.dash.settings.loadFailed} onRetry={settings.reload} />
      ) : null}
      {settings.status === 'ready' ? (
        <Form
          key={version}
          initial={settings.data}
          onSaved={() => {
            setVersion((v) => v + 1);
            settings.reload();
          }}
        />
      ) : null}
    </div>
  );
}
