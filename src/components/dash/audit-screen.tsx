'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import type { AuditEntryDto } from '@/lib/api-schemas';
import { formatDateTime } from '@/lib/format';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';

type Page = { items: AuditEntryDto[]; nextCursor: string | null };

export function AuditScreen() {
  const [action, setAction] = useState('');
  const [entity, setEntity] = useState('');
  const [more, setMore] = useState<AuditEntryDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const query = { limit: 50, ...(action && { action }), ...(entity && { entityType: entity }) };

  const first = useAsync(() => {
    setMore([]);
    setCursor(null);
    return api<Page>('GET', '/audit', { query });
  }, [action, entity]);

  const rows = first.status === 'ready' ? [...first.data.items, ...more] : [];
  const next =
    cursor ?? (first.status === 'ready' && more.length === 0 ? first.data.nextCursor : null);

  async function loadMore() {
    if (!next) return;
    const page = await api<Page>('GET', '/audit', { query: { ...query, cursor: next } });
    setMore((m) => [...m, ...page.items]);
    setCursor(page.nextCursor);
  }

  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.audit.title}</h1>
        <p className="text-sm text-muted-foreground">{t.dash.audit.hint}</p>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.audit.filterAction}
          <Input
            value={action}
            onChange={(e) => setAction(e.target.value.trim())}
            placeholder="sale.voided"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.audit.filterEntity}
          <Input
            value={entity}
            onChange={(e) => setEntity(e.target.value.trim())}
            placeholder="user"
          />
        </label>
      </div>
      <Panel
        title={t.dash.audit.title}
        status={first.status}
        onRetry={first.reload}
        errorTitle={t.dash.audit.loadFailed}
      >
        {first.status === 'ready' ? (
          <div className="grid gap-3">
            <SortableTable<AuditEntryDto>
              caption={t.dash.audit.title}
              rows={rows}
              rowKey={(r) => r.id}
              empty={<EmptyLine title={t.dash.audit.empty} hint={t.dash.audit.emptyHint} />}
              columns={[
                {
                  key: 'at',
                  header: t.dash.audit.time,
                  cell: (r) => (
                    <span className="num whitespace-nowrap">{formatDateTime(new Date(r.at))}</span>
                  ),
                },
                {
                  key: 'actor',
                  header: t.dash.audit.actor,
                  cell: (r) => r.actorName ?? t.dash.audit.system,
                },
                {
                  key: 'action',
                  header: t.dash.audit.action,
                  cell: (r) => <code className="text-xs">{r.action}</code>,
                },
                {
                  key: 'entity',
                  header: t.dash.audit.entity,
                  cell: (r) => `${r.entityType}${r.entityId ? ` ${r.entityId.slice(0, 8)}` : ''}`,
                },
                { key: 'reason', header: t.dash.audit.reason, cell: (r) => r.reason ?? '-' },
                {
                  key: 'detail',
                  header: t.dash.audit.detail,
                  cell: (r) =>
                    r.before || r.after ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-primary-text">
                          {t.dash.audit.showDetail}
                        </summary>
                        <pre className="mt-1 max-w-xl overflow-x-auto rounded bg-muted p-2 text-xs">
                          {JSON.stringify({ before: r.before, after: r.after }, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      '-'
                    ),
                },
              ]}
            />
            {next ? (
              <Button variant="outline" onClick={() => void loadMore()}>
                {t.common.loadMore}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
