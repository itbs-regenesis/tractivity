'use client';

import {
  Activity,
  CalendarOff,
  ClipboardCheck,
  Footprints,
  LogIn,
  LogOut,
  type LucideIcon,
  Radio,
  ReceiptText,
  Store,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import type { RegionDto } from '@/lib/api-schemas';
import type { ActivityDto, ActivityListDto } from '@/lib/api-schemas-store';
import { formatDateTime, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { EmptyLine, Panel } from './panels';

const a = t.admin.activity;
const POLL_MS = 15_000;

const ICON: Record<ActivityDto['kind'], LucideIcon> = {
  SHIFT_OPENED: LogIn,
  SHIFT_CLOSED: LogOut,
  SALE: ReceiptText,
  TRAFFIC: Footprints,
  STOCK_VISIT: Store,
  SCORECARD: ClipboardCheck,
  DAY_OFF: CalendarOff,
};

const TONE: Record<ActivityDto['kind'], string> = {
  SHIFT_OPENED: 'bg-info-soft text-info',
  SHIFT_CLOSED: 'bg-muted text-muted-foreground',
  SALE: 'bg-success-soft text-success',
  TRAFFIC: 'bg-warm-soft text-warm',
  STOCK_VISIT: 'bg-warning-soft text-warning',
  SCORECARD: 'bg-secondary text-secondary-foreground',
  DAY_OFF: 'bg-muted text-muted-foreground',
};

const KINDS = Object.keys(a.kind) as ActivityDto['kind'][];

export function ActivityScreen() {
  const [kind, setKind] = useState('');
  const [regionId, setRegionId] = useState('');
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const feed = useAsync(
    () =>
      api<ActivityListDto>('GET', '/activity', {
        query: { limit: 80, ...(kind && { kind }), ...(regionId && { regionId }) },
      }),
    [kind, regionId],
    { pollMs: POLL_MS },
  );
  const regionList = regions.status === 'ready' ? regions.data.items : [];
  const updated = feed.status === 'ready' ? formatTime(new Date(feed.data.generatedAt)) : null;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={a.title}
        description={a.subtitle}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 text-xs font-bold text-success">
            <Radio className="size-3.5" aria-hidden="true" />
            {a.live}
            {updated ? (
              <span className="font-medium text-muted-foreground">
                {fill(a.updatedAt, { time: updated })}
              </span>
            ) : null}
          </span>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-48 gap-1 text-xs font-medium text-muted-foreground">
          {a.kindLabel}
          <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{a.allKinds}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {a.kind[k]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid min-w-48 gap-1 text-xs font-medium text-muted-foreground">
          {a.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{a.allRegions}</option>
            {regionList.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <Panel
        title={a.title}
        status={feed.status}
        onRetry={feed.reload}
        errorTitle={a.loadFailed}
        skeleton="list"
      >
        {feed.status === 'ready' ? (
          feed.data.items.length === 0 ? (
            <EmptyLine title={a.empty} hint={a.emptyHint} />
          ) : (
            <ol className="grid gap-1">
              {feed.data.items.map((item) => {
                const Icon = ICON[item.kind] ?? Activity;
                const body = (
                  <>
                    <span
                      className={cn(
                        'grid size-10 shrink-0 place-items-center rounded-full',
                        TONE[item.kind],
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="grid min-w-0 gap-0.5">
                      <span className="text-sm">
                        <span className="font-bold">{item.actorName}</span>{' '}
                        <span className="text-xs text-muted-foreground">
                          ({t.account.role[item.actorRole]})
                        </span>{' '}
                        {item.summary}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{item.outletName}</span>
                        <span>{a.kind[item.kind]}</span>
                        <time className="num" dateTime={item.at}>
                          {formatDateTime(new Date(item.at))}
                        </time>
                      </span>
                    </span>
                  </>
                );
                const row =
                  'flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2 transition-colors duration-150';
                return (
                  <li
                    key={`${item.kind}:${item.at}:${item.outletId}:${item.actorName}:${item.summary}`}
                  >
                    {item.href ? (
                      <Link href={item.href} className={cn(row, 'hover:bg-accent')}>
                        {body}
                      </Link>
                    ) : (
                      <div className={row}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )
        ) : null}
      </Panel>
    </div>
  );
}
