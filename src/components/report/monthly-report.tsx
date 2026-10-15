'use client';

import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  addDays,
  businessDateOf,
  daysInMonth,
  firstDayOf,
  type YearMonth,
  yearMonthOf,
} from '@/domain/dates';
import { api } from '@/lib/api-client';
import type { BreakdownDto, OverviewDto } from '@/lib/api-schemas-analytics';
import type { TargetRowDto } from '@/lib/api-schemas-targets';
import { formatDate, formatNumber, formatPercent, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

/** A monthly summary made to be printed (3.2.10): KPIs, per outlet, per BA, per SKU, targets. */
export function MonthlyReport() {
  const [month, setMonth] = useState<YearMonth>(() => yearMonthOf(new Date()));
  const from = firstDayOf(month);
  const last = addDays(firstDayOf(month), daysInMonth(month) - 1);
  const today = businessDateOf(new Date());
  const to = last > today ? today : last;

  const query = { from, to };
  const overview = useAsync(
    () => api<OverviewDto>('GET', '/analytics/overview', { query }),
    [month],
  );
  const outlets = useAsync(
    () =>
      api<BreakdownDto>('GET', '/analytics/breakdown', {
        query: { ...query, dimension: 'outlet' },
      }),
    [month],
  );
  const bas = useAsync(
    () =>
      api<BreakdownDto>('GET', '/analytics/breakdown', { query: { ...query, dimension: 'ba' } }),
    [month],
  );
  const skus = useAsync(
    () =>
      api<BreakdownDto>('GET', '/analytics/breakdown', { query: { ...query, dimension: 'sku' } }),
    [month],
  );
  const targets = useAsync(
    () => api<{ rows: TargetRowDto[] }>('GET', '/targets', { query: { month } }),
    [month],
  );

  const c = overview.data?.current;
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <h1 className="text-2xl font-bold tracking-tight">{t.report.title}</h1>
        <div className="flex items-end gap-3">
          <div className="grid gap-1">
            <Label htmlFor="report-month">{t.targets.month}</Label>
            <Input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value as YearMonth)}
              className="w-44"
            />
          </div>
          <Button type="button" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            {t.report.print}
          </Button>
        </div>
      </div>

      <header className="hidden print:block">
        <h1 className="text-2xl font-bold">{t.report.title}</h1>
        <p>
          {month} · {formatDate(new Date(`${from}T12:00:00+07:00`))} -{' '}
          {formatDate(new Date(`${to}T12:00:00+07:00`))}
        </p>
      </header>

      {c && (
        <section aria-label={t.dash.kpi.title}>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              [t.dash.kpi.net, formatRupiah(c.netRevenue)],
              [t.dash.kpi.units, `${formatNumber(c.units)} pcs`],
              [t.dash.kpi.orders, formatNumber(c.orders)],
              [t.dash.kpi.basket, formatRupiah(c.averageBasket)],
              [t.dash.kpi.discount, formatPercent(c.discountBps)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-lg font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <Table
        title={t.report.byOutlet}
        head={[
          t.analytics.columns.name,
          t.analytics.columns.orders,
          t.analytics.columns.net,
          t.analytics.columns.units,
        ]}
        rows={(outlets.data?.rows ?? [])
          .filter((r) => r.orders > 0)
          .map((r) => [
            r.label,
            formatNumber(r.orders),
            formatRupiah(r.net),
            formatNumber(r.units),
          ])}
      />
      <Table
        title={t.report.byBa}
        head={[
          t.analytics.columns.name,
          t.analytics.columns.orders,
          t.analytics.columns.net,
          t.analytics.columns.units,
        ]}
        rows={(bas.data?.rows ?? [])
          .filter((r) => r.orders > 0)
          .map((r) => [
            r.label,
            formatNumber(r.orders),
            formatRupiah(r.net),
            formatNumber(r.units),
          ])}
      />
      <Table
        title={t.report.targets}
        head={[
          t.analytics.columns.name,
          t.targets.revenueTarget,
          t.targets.achieved,
          t.targets.attainment,
        ]}
        rows={(targets.data?.rows ?? []).map((r) => [
          r.fullName,
          r.set ? formatRupiah(r.revenue.target) : t.targets.notSet,
          formatRupiah(r.revenue.achieved),
          r.set ? formatPercent(r.revenue.pace.attainmentBps) : '-',
        ])}
      />
      <Table
        title={t.report.bySku}
        head={[
          t.analytics.columns.name,
          t.analytics.columns.units,
          t.analytics.columns.net,
          t.analytics.columns.sellThrough,
        ]}
        rows={(skus.data?.rows ?? [])
          .filter((r) => r.units !== 0)
          .slice(0, 31)
          .map((r) => [
            `${r.label} (${r.sublabel ?? ''})`,
            formatNumber(r.units),
            formatRupiah(r.net),
            formatPercent(r.sellThroughBps ?? 0),
          ])}
      />
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <section className="grid grid-cols-1 gap-2 break-inside-avoid">
      <h2 className="font-semibold">{title}</h2>
      <ScrollRegion className="overflow-x-auto rounded-lg border print:overflow-visible">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-muted/50 text-left">
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className="border-t">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {row[0]}
                </th>
                {head.slice(1).map((column, offset) => (
                  <td key={column} className="px-3 py-2">
                    {row[offset + 1]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}
