'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import type { RegionDto } from '@/lib/api-schemas';
import type { VisitPlanDto, VisitStoreDto } from '@/lib/api-schemas-ops';
import { formatNumber } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { EmptyLine, Panel, StatCard } from './panels';
import { SortableTable } from './sortable-table';
import { ClassChip } from './stock-live-screen';

const v = t.admin.visits;

const since = (days: number | null) =>
  days === null ? v.never : days === 0 ? v.today : fill(v.daysAgo, { n: days });

/**
 * Which stores need a visit (D140): out of stock, no shelf count for two weeks, no scorecard for a
 * month. The stores with the most reasons come first, then the highest classes. Nothing is sent
 * anywhere; this is the list the supervisor works down, and every row goes straight to the form.
 */
export function VisitPlanScreen() {
  const [regionId, setRegionId] = useState('');
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const plan = useAsync(
    () => api<VisitPlanDto>('GET', '/visit-plan', { query: { ...(regionId && { regionId }) } }),
    [regionId],
    { pollMs: 60_000 },
  );
  const stores = plan.status === 'ready' ? plan.data.stores : [];
  const counts = useMemo(
    () => ({
      need: stores.filter((s) => s.alerts.length > 0).length,
      out: stores.filter((s) => s.alerts.includes('OUT_OF_STOCK')).length,
      noStock: stores.filter((s) => s.alerts.includes('NO_STOCK_VISIT')).length,
      noCard: stores.filter((s) => s.alerts.includes('NO_SCORECARD')).length,
    }),
    [stores],
  );
  const regionList = regions.status === 'ready' ? regions.data.items : [];

  return (
    <div className="grid gap-6">
      <PageHeader title={v.title} description={v.subtitle} note={v.rule} />
      <label className="grid max-w-60 gap-1 text-xs font-medium text-muted-foreground">
        {v.region}
        <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
          <option value="">{v.allRegions}</option>
          {regionList.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={v.summary.needVisit} value={formatNumber(counts.need)} />
        <StatCard label={v.summary.out} value={formatNumber(counts.out)} />
        <StatCard label={v.summary.noStock} value={formatNumber(counts.noStock)} />
        <StatCard label={v.summary.noCard} value={formatNumber(counts.noCard)} />
      </div>
      <Panel
        title={v.title}
        status={plan.status}
        onRetry={plan.reload}
        errorTitle={v.loadFailed}
        skeleton="table"
      >
        <SortableTable<VisitStoreDto>
          caption={v.title}
          rows={stores}
          rowKey={(r) => r.outletId}
          empty={<EmptyLine title={v.empty} />}
          columns={[
            {
              key: 'store',
              header: v.col.store,
              sortValue: (r) => r.outletName,
              cell: (r) => <span className="font-bold">{r.outletName}</span>,
            },
            {
              key: 'region',
              header: v.col.region,
              sortValue: (r) => r.regionName,
              cell: (r) => r.regionName,
            },
            {
              key: 'cls',
              header: v.col.cls,
              sortValue: (r) => r.classCode ?? 'zzz',
              cell: (r) => <ClassChip code={r.classCode} />,
            },
            {
              key: 'alerts',
              header: v.col.alerts,
              sortValue: (r) => r.alerts.length,
              cell: (r) =>
                r.alerts.length === 0 ? (
                  <span className="text-xs font-medium text-success">{v.ok}</span>
                ) : (
                  <span className="flex flex-wrap gap-1">
                    {r.alerts.map((a) => (
                      <span
                        key={a}
                        className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-warning"
                      >
                        {v.alert[a]}
                      </span>
                    ))}
                  </span>
                ),
            },
            {
              key: 'stock',
              header: v.col.stock,
              sortValue: (r) => r.daysSinceStockVisit ?? 9999,
              cell: (r) => (
                <span className="num whitespace-nowrap">{since(r.daysSinceStockVisit)}</span>
              ),
            },
            {
              key: 'card',
              header: v.col.card,
              sortValue: (r) => r.daysSinceScorecard ?? 9999,
              cell: (r) => (
                <span className="num whitespace-nowrap">
                  {since(r.daysSinceScorecard)}
                  {r.lastScorePercent !== null ? ` (${Math.round(r.lastScorePercent)}%)` : ''}
                </span>
              ),
            },
            {
              key: 'act',
              header: v.col.act,
              cell: () => (
                <span className="flex gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href="/dasbor/stok-toko/cek">{v.countStock}</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href="/dasbor/scorecard/baru">{v.fillCard}</Link>
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </Panel>
    </div>
  );
}
