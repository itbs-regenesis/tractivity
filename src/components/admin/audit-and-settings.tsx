'use client';

import { useState } from 'react';
import { ListShell } from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { UserDto } from '@/lib/api-schemas';
import type { AuditRowDto, SettingsDto } from '@/lib/api-schemas-admin';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';

const ENTITY_TYPES = [
  'sales_order',
  'stock_request',
  'outlet',
  'product',
  'user',
  'promotion',
  'sales_target',
  'settings',
  'export',
  'outlet_price',
] as const;

/** The audit log, read only (3.2.11): who did what, when, with the values before and after. */
export function AuditScreen() {
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const users = useAsync(() => apiAll<UserDto>('/users'), []);
  const list = usePagedList<AuditRowDto>('/audit', {
    action: action.trim() || undefined,
    entityType: entityType || undefined,
    actorId: actorId || undefined,
    from: from || undefined,
    to: to || undefined,
  });
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.audit.title}</h1>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor="audit-action">{t.audit.action}</Label>
          <Input
            id="audit-action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="sale.void"
            className="w-48"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-entity">{t.audit.entity}</Label>
          <NativeSelect
            id="audit-entity"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="w-48"
          >
            <option value="">{t.audit.all}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-actor">{t.audit.actor}</Label>
          <NativeSelect
            id="audit-actor"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            className="w-56"
          >
            <option value="">{t.audit.all}</option>
            {(users.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-from">{t.dash.from}</Label>
          <Input
            id="audit-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-44"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-to">{t.dash.to}</Label>
          <Input
            id="audit-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-44"
          />
        </div>
      </div>

      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={action !== '' || entityType !== '' || actorId !== '' || from !== '' || to !== ''}
      >
        <ul className="grid grid-cols-1 gap-2">
          {list.items.map((row) => {
            const expanded = open === row.id;
            return (
              <li key={row.id} className="rounded-xl border bg-card px-4 py-3">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : row.id)}
                  className="flex min-h-12 w-full flex-wrap items-baseline justify-between gap-x-4 text-left"
                >
                  <span className="font-semibold">{row.action}</span>
                  <span className="text-sm text-muted-foreground">
                    {row.actorName ?? t.audit.system} · {row.entityType}
                    {row.entityId ? ` ${row.entityId.slice(0, 8)}` : ''} ·{' '}
                    {formatDateTime(new Date(row.at))}
                  </span>
                </button>
                {expanded && (
                  <div className="grid grid-cols-1 gap-2 pt-2 text-xs md:grid-cols-2">
                    <Json label={t.audit.before} value={row.before} />
                    <Json label={t.audit.after} value={row.after} />
                    <p className="text-muted-foreground md:col-span-2">
                      {row.ip ?? '-'} · {row.requestId ?? '-'}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {list.hasMore && (
          <Button
            type="button"
            variant="outline"
            disabled={list.loadingMore}
            onClick={() => list.loadMore()}
          >
            {t.history.loadMore}
          </Button>
        )}
      </ListShell>
    </div>
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="font-medium">{label}</p>
      <pre className="overflow-x-auto rounded-lg bg-muted p-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {value === null || value === undefined ? '-' : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

/** Operator settings (3.2.11): the numbers the rules read, each validated on the server. */
export function SettingsScreen() {
  const state = useAsync(() => api<SettingsDto>('GET', '/settings'), []);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fields = [
    ['voidWindowMinutes', t.settings.voidWindow, t.settings.voidWindowHint],
    ['lowStockThreshold', t.settings.lowStock, t.settings.lowStockHint],
    ['coverDaysThreshold', t.settings.cover, t.settings.coverHint],
    ['defaultOpeningQty', t.settings.opening, t.settings.openingHint],
    ['idleHoursThreshold', t.settings.idle, t.settings.idleHint],
  ] as const;

  if (state.status === 'loading')
    return <p className="text-muted-foreground">{t.common.loading}</p>;
  if (state.status === 'error') {
    return (
      <p role="alert" className="text-danger">
        {describeError(state.error)}
      </p>
    );
  }
  const data = state.data;
  const values: Record<string, string> = edit ?? {
    ...Object.fromEntries(fields.map(([key]) => [key, String(data[key])])),
    businessName: data.businessName,
  };

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { businessName: values.businessName?.trim() };
      for (const [key] of fields) body[key] = Number(values[key]);
      await api('PATCH', '/settings', { body });
      setNotice(t.settings.saved);
      setEdit(null);
      state.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:max-w-xl">
      <h1 className="text-2xl font-bold tracking-tight">{t.settings.title}</h1>
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}
      <div className="grid gap-1">
        <Label htmlFor="set-name">{t.settings.businessName}</Label>
        <Input
          id="set-name"
          value={values.businessName ?? ''}
          maxLength={60}
          onChange={(e) => setEdit({ ...values, businessName: e.target.value })}
        />
      </div>
      {fields.map(([key, label, hint]) => (
        <div key={key} className="grid gap-1">
          <Label htmlFor={`set-${key}`}>{label}</Label>
          <Input
            id={`set-${key}`}
            inputMode="numeric"
            value={values[key] ?? ''}
            onChange={(e) =>
              setEdit({ ...values, [key]: e.target.value.replace(/\D/g, '').slice(0, 5) })
            }
          />
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      ))}
      <Button type="button" size="lg" disabled={busy || edit === null} onClick={save}>
        {t.common.save}
      </Button>
    </div>
  );
}
