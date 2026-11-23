'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { DateField } from '@/components/ui/date-field';
import { NativeSelect } from '@/components/ui/native-select';
import { type BusinessDate, monthOfDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import type { ReconciliationDto, ReconRowDto } from '@/lib/api-schemas-guardian';
import { formatMonth, formatNumber, formatPct } from '@/lib/format';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { GuardianImport } from './guardian-import';
import { NamePair } from './name-pair';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import type { RatioHistory } from './verify-types';

const STATUS_STYLE: Record<ReconRowDto['status'], 'secondary' | 'destructive' | 'outline'> = {
  SESUAI: 'secondary',
  MELEBIHI: 'destructive',
  TIDAK_ADA_DI_LAPORAN: 'outline',
};

const ratioText = (ratio: number | null) => (ratio === null ? '-' : formatPct(ratio * 100));

export function VerifyScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const [month, setMonth] = useState<string>(monthOfDate(today));
  const [filter, setFilter] = useState<'all' | 'MELEBIHI' | 'TIDAK_ADA_DI_LAPORAN' | 'SESUAI'>(
    'all',
  );
  const recon = useAsync(
    () => api<ReconciliationDto>('GET', '/guardian/reconciliation', { query: { month } }),
    [month],
  );
  const ratios = useAsync(
    () => api<RatioHistory>('GET', '/guardian/ratios'),
    [recon.status === 'ready' ? recon.data.status : ''],
  );

  const rows =
    recon.status === 'ready'
      ? recon.data.rows.filter((r) => r.claimed > 0 && (filter === 'all' || r.status === filter))
      : [];
  return (
    <div className="grid gap-6">
      <PageHeader title={t.dash.verify.title} note={!isManager ? t.dash.verify.viewOnly : null} />
      <p className="max-w-3xl rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
        {t.dash.verify.note}
      </p>

      {isManager ? (
        <GuardianImport
          today={today}
          onFinalized={() => {
            recon.reload();
            ratios.reload();
          }}
        />
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>*:first-child]:col-span-2">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.verify.month}
          <DateField mode="month" value={month} onValueChange={(v) => v && setMonth(v)} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.verify.filterStatus}
          <NativeSelect value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">{t.common.all}</option>
            <option value="MELEBIHI">{t.dash.verify.statusName.MELEBIHI}</option>
            <option value="TIDAK_ADA_DI_LAPORAN">
              {t.dash.verify.statusName.TIDAK_ADA_DI_LAPORAN}
            </option>
            <option value="SESUAI">{t.dash.verify.statusName.SESUAI}</option>
          </NativeSelect>
        </label>
        <div className="flex items-end">
          {recon.status === 'ready' ? (
            <Badge
              variant={recon.data.status === 'FINAL' ? 'default' : 'outline'}
              className="min-h-9 max-w-full shrink whitespace-normal px-3 text-left text-sm"
            >
              {formatMonth(month)}:{' '}
              {recon.data.status === 'FINAL'
                ? t.dash.verify.statusFinal
                : t.dash.verify.statusProvisional}
            </Badge>
          ) : null}
        </div>
      </div>

      <Panel
        title={t.dash.verify.results}
        status={recon.status}
        onRetry={recon.reload}
        errorTitle={t.dash.verify.loadFailed}
      >
        {recon.status === 'ready' ? (
          recon.data.status === 'SEMENTARA' ? (
            <EmptyLine title={t.dash.verify.emptyFinal} hint={t.dash.verify.emptyFinalHint} />
          ) : (
            <div className="grid gap-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-secondary px-4 py-3">
                  <p className="text-xs text-secondary-foreground">{t.dash.verify.claimed}</p>
                  <p className="num text-2xl font-bold text-secondary-foreground">
                    {formatNumber(recon.data.overall.claimed)}
                  </p>
                </div>
                <div className="rounded-xl bg-secondary px-4 py-3">
                  <p className="text-xs text-secondary-foreground">{t.dash.verify.verified}</p>
                  <p className="num text-2xl font-bold text-secondary-foreground">
                    {formatNumber(recon.data.overall.verified)}
                  </p>
                </div>
                <div className="rounded-xl bg-secondary px-4 py-3">
                  <p className="text-xs text-secondary-foreground">{t.dash.verify.ratio}</p>
                  <p className="num text-2xl font-bold text-secondary-foreground">
                    {ratioText(recon.data.overall.ratio)}
                  </p>
                </div>
              </div>

              <section className="grid gap-2">
                <h3 className="font-semibold">{t.dash.verify.perBa}</h3>
                <SortableTable
                  caption={t.dash.verify.perBa}
                  rows={recon.data.perBa}
                  rowKey={(r) => r.baId}
                  initialSort={{ key: 'ratio', direction: 'asc' }}
                  columns={[
                    {
                      key: 'ba',
                      header: t.dash.verify.ba,
                      sortValue: (r) => r.baName,
                      cell: (r) => r.baName,
                    },
                    {
                      key: 'claimed',
                      header: t.dash.verify.claimed,
                      align: 'right',
                      sortValue: (r) => r.claimed,
                      cell: (r) => formatNumber(r.claimed),
                    },
                    {
                      key: 'verified',
                      header: t.dash.verify.verified,
                      align: 'right',
                      sortValue: (r) => r.verified,
                      cell: (r) => formatNumber(r.verified),
                    },
                    {
                      key: 'ratio',
                      header: t.dash.verify.ratio,
                      align: 'right',
                      sortValue: (r) => r.ratio ?? 2,
                      cell: (r) => ratioText(r.ratio),
                    },
                  ]}
                />
              </section>

              <section className="grid gap-2">
                <h3 className="font-semibold">{t.dash.verify.results}</h3>
                <SortableTable<ReconRowDto>
                  caption={t.dash.verify.results}
                  rows={rows}
                  rowKey={(r) => `${r.outletId}-${r.productId}-${r.baId ?? ''}`}
                  initialSort={{ key: 'diff', direction: 'desc' }}
                  empty={<EmptyLine title={t.dash.verify.emptyRows} />}
                  columns={[
                    {
                      key: 'outlet',
                      header: t.dash.verify.outlet,
                      sortValue: (r) => r.outletName,
                      cell: (r) => <NamePair ours={r.outletName} guardian={r.outletGuardianName} />,
                    },
                    {
                      key: 'product',
                      header: t.dash.verify.product,
                      sortValue: (r) => r.productName,
                      cell: (r) => (
                        <NamePair ours={r.productName} guardian={r.productGuardianName} />
                      ),
                    },
                    {
                      key: 'ba',
                      header: t.dash.verify.ba,
                      sortValue: (r) => r.baName ?? '',
                      cell: (r) => r.baName ?? '-',
                    },
                    {
                      key: 'claimed',
                      header: t.dash.verify.claimed,
                      align: 'right',
                      sortValue: (r) => r.claimed,
                      cell: (r) => formatNumber(r.claimed),
                    },
                    {
                      key: 'guardian',
                      header: t.dash.verify.guardian,
                      align: 'right',
                      sortValue: (r) => r.guardianQty,
                      cell: (r) => formatNumber(r.guardianQty),
                    },
                    {
                      key: 'verified',
                      header: t.dash.verify.verified,
                      align: 'right',
                      sortValue: (r) => r.verified,
                      cell: (r) => formatNumber(r.verified),
                    },
                    {
                      key: 'diff',
                      header: t.dash.verify.diff,
                      align: 'right',
                      sortValue: (r) => r.diff,
                      cell: (r) => formatNumber(r.diff),
                    },
                    {
                      key: 'status',
                      header: t.dash.verify.status,
                      sortValue: (r) => r.status,
                      cell: (r) => (
                        <Badge variant={STATUS_STYLE[r.status]}>
                          {t.dash.verify.statusName[r.status]}
                        </Badge>
                      ),
                    },
                  ]}
                />
              </section>
            </div>
          )
        ) : null}
      </Panel>

      <Panel title={t.dash.verify.perMonth} status={ratios.status} onRetry={ratios.reload}>
        {ratios.status === 'ready' ? (
          <SortableTable
            caption={t.dash.verify.perMonth}
            rows={ratios.data.items}
            rowKey={(r) => `${r.month}-${r.baId}`}
            empty={<EmptyLine title={t.dash.verify.ratioHistoryEmpty} />}
            columns={[
              {
                key: 'month',
                header: t.dash.verify.month,
                sortValue: (r) => r.month,
                cell: (r) => formatMonth(r.month),
              },
              {
                key: 'ba',
                header: t.dash.verify.ba,
                sortValue: (r) => r.baName,
                cell: (r) => r.baName,
              },
              {
                key: 'claimed',
                header: t.dash.verify.claimed,
                align: 'right',
                sortValue: (r) => r.claimed,
                cell: (r) => formatNumber(r.claimed),
              },
              {
                key: 'verified',
                header: t.dash.verify.verified,
                align: 'right',
                sortValue: (r) => r.verified,
                cell: (r) => formatNumber(r.verified),
              },
              {
                key: 'ratio',
                header: t.dash.verify.ratio,
                align: 'right',
                sortValue: (r) => r.ratio ?? 2,
                cell: (r) => ratioText(r.ratio),
              },
            ]}
          />
        ) : null}
      </Panel>
    </div>
  );
}
