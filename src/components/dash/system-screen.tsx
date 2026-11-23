'use client';

import { useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { SessionRowDto, SystemInfoDto } from '@/lib/api-schemas-store';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idNotify } from '@/lib/i18n/id-notify';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { EmptyLine, Panel, StatCard } from './panels';
import { SortableTable } from './sortable-table';

const a = t.admin.system;

function uptimeText(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days > 0
    ? fill(a.overview.uptimeValue, { d: days, h: hours, m: minutes })
    : fill(a.overview.uptimeShort, { h: hours, m: minutes });
}

export function SystemScreen() {
  const [tab, setTab] = useState('overview');
  return (
    <div className="grid gap-6">
      <PageHeader title={a.title} description={a.subtitle} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto max-w-full flex-wrap justify-start">
          <TabsTrigger value="overview">{a.tabs.overview}</TabsTrigger>
          <TabsTrigger value="sessions">{a.tabs.sessions}</TabsTrigger>
          <TabsTrigger value="security">{a.tabs.security}</TabsTrigger>
          <TabsTrigger value="database">{a.tabs.database}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <Overview />
        </TabsContent>
        <TabsContent value="sessions" className="mt-4">
          <Sessions />
        </TabsContent>
        <TabsContent value="security" className="mt-4">
          <Security />
        </TabsContent>
        <TabsContent value="database" className="mt-4">
          <Database />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function useSystemInfo() {
  return useAsync(() => api<SystemInfoDto>('GET', '/system/info'), [], { pollMs: 30_000 });
}

function Overview() {
  const info = useSystemInfo();
  const d = info.status === 'ready' ? info.data : null;
  return (
    <div className="grid gap-4">
      <Panel
        title={a.overview.app}
        status={info.status}
        onRetry={info.reload}
        errorTitle={a.overview.loadFailed}
      >
        {d ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={a.overview.version} value={d.app.version} />
            <StatCard label={a.overview.uptime} value={uptimeText(d.app.uptimeSeconds)} />
            <StatCard label={a.overview.node} value={d.app.nodeVersion} />
            <StatCard
              label={a.overview.latency}
              value={fill(a.overview.latencyValue, { ms: d.database.latencyMs })}
            />
          </div>
        ) : null}
      </Panel>
      <Panel title={a.overview.db} status={info.status} onRetry={info.reload}>
        {d ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={a.overview.dbVersion} value={d.database.version} />
            <StatCard label={a.overview.dbSize} value={formatBytes(d.database.sizeBytes)} />
            <StatCard label={a.overview.connections} value={formatNumber(d.database.connections)} />
            <StatCard
              label={a.overview.migrations}
              value={formatNumber(d.database.migrationsApplied)}
            />
          </div>
        ) : null}
      </Panel>
      <Panel title={idNotify.admin.title} status={info.status} onRetry={info.reload}>
        {d ? <PushPanel push={d.push} /> : null}
      </Panel>
      <Panel title={a.overview.config} status={info.status} onRetry={info.reload}>
        {d ? (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              [a.overview.appUrl, d.settings.appUrl],
              [a.overview.proxy, d.settings.trustedProxy],
              [a.overview.anomalyJob, d.settings.anomalyJob],
              [a.overview.logLevel, d.settings.logLevel],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-muted/60 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium break-all">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Panel>
    </div>
  );
}

function PushPanel({ push }: { push: SystemInfoDto['push'] }) {
  const m = idNotify;
  const why = push.status.reason ? m.statusReason[push.status.reason] : null;
  const headline =
    push.status.state === 'ON'
      ? m.card.statusOn
      : `${push.status.state === 'BROKEN' ? m.card.statusBroken : m.card.statusOff}${why ? ` (${why}).` : ''}`;
  const job = !push.status.jobEnabled
    ? m.admin.jobDisabled
    : push.job.lastRunAt
      ? fill(m.admin.jobRunning, { time: formatDateTime(new Date(push.job.lastRunAt)) })
      : m.admin.jobNever;
  return (
    <div className="grid gap-3">
      <p
        role="status"
        className={cn(
          'rounded-2xl px-4 py-3 text-sm font-medium',
          push.status.state === 'ON'
            ? 'bg-success-soft text-success'
            : 'bg-warning-soft text-warning',
        )}
      >
        {headline}
        {push.status.state !== 'ON' ? ` ${m.admin.howTo}` : ''}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={m.admin.job} value={job} />
        <StatCard label={m.admin.devices} value={formatNumber(push.devices)} />
        <StatCard label={m.admin.people} value={formatNumber(push.people)} />
        <StatCard label={m.admin.sent24} value={formatNumber(push.sentLast24h)} />
      </div>
      {push.failing > 0 ? (
        <p className="text-sm text-warning">
          {m.admin.failing}: {formatNumber(push.failing)}
        </p>
      ) : null}
      {push.job.lastError && push.status.state === 'ON' ? (
        <p role="alert" className="text-sm text-danger">
          {fill(m.admin.jobError, { error: push.job.lastError })}
        </p>
      ) : null}
    </div>
  );
}

function Sessions() {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const list = useAsync(() => api<{ items: SessionRowDto[] }>('GET', '/system/sessions'), [], {
    pollMs: 30_000,
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = list.status === 'ready' ? list.data.items : [];

  async function revoke(row: SessionRowDto) {
    const ok = await confirm({
      title: a.sessions.confirmTitle,
      body: fill(a.sessions.confirmBody, { name: row.fullName }),
      confirmLabel: a.sessions.confirmLabel,
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(row.id);
    try {
      await api('DELETE', `/system/sessions/${row.id}`);
      toast({ tone: 'success', title: a.sessions.revoked });
      list.reload();
    } catch (e) {
      toast({ tone: 'error', title: describeError(e) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{a.sessions.hint}</p>
      <Panel
        title={a.sessions.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={a.sessions.loadFailed}
        skeleton="table"
      >
        <SortableTable<SessionRowDto>
          caption={a.sessions.title}
          rows={rows}
          rowKey={(r) => r.id}
          empty={<EmptyLine title={a.sessions.empty} />}
          columns={[
            {
              key: 'user',
              header: a.sessions.col.user,
              sortValue: (r) => r.fullName,
              cell: (r) => (
                <span className="grid">
                  <span className="font-bold">{r.fullName}</span>
                  <span className="text-xs text-muted-foreground">{r.username}</span>
                </span>
              ),
            },
            {
              key: 'role',
              header: a.sessions.col.role,
              sortValue: (r) => r.role,
              cell: (r) => t.account.role[r.role],
            },
            {
              key: 'device',
              header: a.sessions.col.device,
              cell: (r) => (
                <span className="block max-w-64 truncate text-xs" title={r.userAgent ?? ''}>
                  {r.userAgent ?? '-'}
                </span>
              ),
            },
            {
              key: 'ip',
              header: a.sessions.col.ip,
              cell: (r) => <span className="num">{r.ip ?? '-'}</span>,
            },
            {
              key: 'last',
              header: a.sessions.col.last,
              sortValue: (r) => r.lastSeenAt,
              cell: (r) => (
                <span className="num whitespace-nowrap">
                  {formatDateTime(new Date(r.lastSeenAt))}
                </span>
              ),
            },
            {
              key: 'since',
              header: a.sessions.col.since,
              sortValue: (r) => r.createdAt,
              cell: (r) => (
                <span className="num whitespace-nowrap">
                  {formatDateTime(new Date(r.createdAt))}
                </span>
              ),
            },
            {
              key: 'action',
              header: a.sessions.col.action,
              cell: (r) =>
                r.isCurrent ? (
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-secondary-foreground">
                    {a.sessions.current}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === r.id}
                    onClick={() => void revoke(r)}
                  >
                    {a.sessions.revoke}
                  </Button>
                ),
            },
          ]}
        />
      </Panel>
    </div>
  );
}

type Lockout = { username: string; failures: number; lastAt: string };
type Attempt = { username: string; ip: string | null; succeeded: boolean; at: string };

function Security() {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [failedOnly, setFailedOnly] = useState<'all' | 'failed'>('failed');
  const locks = useAsync(() => api<{ items: Lockout[] }>('GET', '/system/lockouts'), [], {
    pollMs: 20_000,
  });
  const attempts = useAsync(
    () =>
      api<{ items: Attempt[] }>('GET', '/system/login-activity', {
        query: { failedOnly: failedOnly === 'failed' ? 'true' : 'false', limit: 100 },
      }),
    [failedOnly],
    { pollMs: 20_000 },
  );

  async function unlock(row: Lockout) {
    const ok = await confirm({
      title: fill(a.security.unlockTitle, { name: row.username }),
      body: a.security.unlockBody,
      confirmLabel: a.security.unlockConfirm,
    });
    if (!ok) return;
    try {
      await api('DELETE', `/system/lockouts/${encodeURIComponent(row.username)}`);
      toast({ tone: 'success', title: a.security.unlocked });
      locks.reload();
      attempts.reload();
    } catch (e) {
      toast({ tone: 'error', title: describeError(e) });
    }
  }

  return (
    <div className="grid gap-4">
      <Panel
        title={a.security.locks}
        status={locks.status}
        onRetry={locks.reload}
        errorTitle={a.security.loadFailed}
        skeleton="list"
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{a.security.locksHint}</p>
          {locks.status === 'ready' && locks.data.items.length === 0 ? (
            <EmptyLine title={a.security.locksEmpty} />
          ) : null}
          {locks.status === 'ready' && locks.data.items.length > 0 ? (
            <ul className="grid gap-2">
              {locks.data.items.map((row) => (
                <li
                  key={row.username}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-warning-soft px-4 py-3"
                >
                  <span className="grid">
                    <span className="font-bold">{row.username}</span>
                    <span className="text-xs text-muted-foreground">
                      {fill(a.security.failures, { n: row.failures })},{' '}
                      <span className="num">{formatDateTime(new Date(row.lastAt))}</span>
                    </span>
                  </span>
                  <Button size="sm" onClick={() => void unlock(row)}>
                    {a.security.unlock}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Panel>

      <Panel
        title={a.security.activity}
        status={attempts.status}
        onRetry={attempts.reload}
        errorTitle={a.security.loadFailed}
        skeleton="table"
        action={
          <Segmented
            label={a.security.activity}
            variant="track"
            value={failedOnly}
            onChange={setFailedOnly}
            options={[
              { value: 'failed', label: a.security.onlyFailed },
              { value: 'all', label: t.admin.activity.allKinds },
            ]}
          />
        }
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{a.security.activityHint}</p>
          <SortableTable<Attempt>
            caption={a.security.activity}
            rows={attempts.status === 'ready' ? attempts.data.items : []}
            rowKey={(r) => `${r.at}:${r.username}:${r.ip ?? ''}`}
            initialSort={{ key: 'time', direction: 'desc' }}
            empty={<EmptyLine title={a.security.empty} />}
            columns={[
              {
                key: 'time',
                header: a.security.col.time,
                sortValue: (r) => r.at,
                cell: (r) => (
                  <span className="num whitespace-nowrap">{formatDateTime(new Date(r.at))}</span>
                ),
              },
              {
                key: 'user',
                header: a.security.col.user,
                sortValue: (r) => r.username,
                cell: (r) => <span className="font-medium">{r.username}</span>,
              },
              {
                key: 'ip',
                header: a.security.col.ip,
                cell: (r) => <span className="num">{r.ip ?? '-'}</span>,
              },
              {
                key: 'result',
                header: a.security.col.result,
                sortValue: (r) => (r.succeeded ? 1 : 0),
                cell: (r) => (
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-xs font-bold',
                      r.succeeded ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
                    )}
                  >
                    {r.succeeded ? a.security.ok : a.security.failed}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </Panel>
    </div>
  );
}

function BackupDownload({ name }: { name: string }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiDownload(`/system/backups/${encodeURIComponent(name)}`);
          toast({ tone: 'success', title: a.database.downloaded });
        } catch (e) {
          toast({ tone: 'error', title: describeError(e) });
        } finally {
          setBusy(false);
        }
      }}
    >
      {a.database.download}
    </Button>
  );
}

function Database() {
  const info = useSystemInfo();
  const d = info.status === 'ready' ? info.data : null;
  const demo = d ? d.demoData.users + d.demoData.outlets + d.demoData.shifts : 0;
  return (
    <div className="grid gap-4">
      <Panel
        title={a.database.demo}
        status={info.status}
        onRetry={info.reload}
        errorTitle={a.database.loadFailed}
      >
        {d ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">{a.database.demoHint}</p>
            {demo === 0 ? (
              <p className="text-sm font-medium text-success">{a.database.demoNone}</p>
            ) : (
              <>
                <p className="text-sm font-bold text-warning">
                  {fill(a.database.demoCounts, d.demoData)}
                </p>
                <p className="rounded-xl bg-muted px-3 py-2 font-mono text-xs">
                  {a.database.demoHowTo}
                </p>
              </>
            )}
          </div>
        ) : null}
      </Panel>

      <Panel title={a.database.backups} status={info.status} onRetry={info.reload} skeleton="list">
        {d ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              {d.backups.folderVisible ? a.database.backupsHint : a.database.backupsHidden}
            </p>
            {d.backups.folderVisible ? (
              <SortableTable<SystemInfoDto['backups']['files'][number]>
                caption={a.database.backups}
                rows={d.backups.files}
                rowKey={(r) => r.name}
                pageSize={null}
                empty={<EmptyLine title={a.database.backupEmpty} />}
                columns={[
                  { key: 'name', header: a.database.backupCol.name, cell: (r) => r.name },
                  {
                    key: 'size',
                    header: a.database.backupCol.size,
                    align: 'right',
                    cell: (r) => <span className="num">{formatBytes(r.sizeBytes)}</span>,
                  },
                  {
                    key: 'download',
                    header: a.database.backupCol.action,
                    cell: (r) => <BackupDownload name={r.name} />,
                  },
                  {
                    key: 'time',
                    header: a.database.backupCol.time,
                    cell: (r) => (
                      <span className="num">{formatDateTime(new Date(r.modifiedAt))}</span>
                    ),
                  },
                ]}
              />
            ) : null}
          </div>
        ) : null}
      </Panel>

      <Panel title={a.database.tables} status={info.status} onRetry={info.reload} skeleton="table">
        {d ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{a.database.tablesHint}</p>
            <SortableTable<SystemInfoDto['tables'][number]>
              caption={a.database.tables}
              rows={d.tables}
              rowKey={(r) => r.name}
              initialSort={{ key: 'size', direction: 'desc' }}
              columns={[
                {
                  key: 'name',
                  header: a.database.col.name,
                  sortValue: (r) => r.name,
                  cell: (r) => <code className="text-xs">{r.name}</code>,
                },
                {
                  key: 'rows',
                  header: a.database.col.rows,
                  align: 'right',
                  sortValue: (r) => r.rows,
                  cell: (r) => <span className="num">{formatNumber(r.rows)}</span>,
                },
                {
                  key: 'size',
                  header: a.database.col.size,
                  align: 'right',
                  sortValue: (r) => r.sizeBytes,
                  cell: (r) => <span className="num">{formatBytes(r.sizeBytes)}</span>,
                },
              ]}
            />
            <p className="text-xs text-muted-foreground">{a.database.maintenanceHint}</p>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
