import { Card, CardContent } from '@/components/ui/card';
import type { EvalGroupDto, EvalItemDto } from '@/lib/api-schemas-kpi';
import { formatAmount, formatBusinessDate, formatPct, formatRupiah } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { ProgressBar, StatusPill } from './status-pill';

/** The unit written after a figure; a rupiah figure already carries "Rp" in front. */
export const unitAfter = (metric: EvalItemDto['metric']): string =>
  metric === 'nominal_transaksi' ? '' : t.kpi.unit[metric];

export function metricValue(metric: EvalItemDto['metric'], value: number): string {
  if (metric === 'nominal_transaksi') return formatRupiah(Math.round(value));
  return metric === 'unit_per_transaksi'
    ? formatAmount(Math.floor(value * 10 + 1e-9) / 10)
    : formatAmount(value);
}

/** One KPI of a DA: what was reached against the target, with the colour, the bar and the words. */
export function KpiItemCard({ item }: { item: EvalItemDto }) {
  const label = t.kpi.status[item.status ?? 'red'];
  const words = item.status ? t.ba.perf.status[item.status] : '';
  return (
    <Card className="gap-3 py-4">
      <CardContent className="grid gap-3 px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold">{item.kpiName}</h3>
            <p className="text-xs text-muted-foreground">
              {t.kpi.metric[item.metric]}
              {item.outletName
                ? `, ${fill(t.ba.perf.onlyOutlet, { outlet: item.outletName })}`
                : ''}
            </p>
          </div>
          {item.status ? <StatusPill status={item.status} label={words} /> : null}
        </div>

        {item.target === null || item.pct === null || item.status === null ? (
          <p className="text-sm text-muted-foreground">{t.ba.perf.noWorkingDay}</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="num text-3xl font-bold tracking-tight">{formatPct(item.pct)}</p>
              <p className="num text-right text-sm text-muted-foreground">
                {metricValue(item.metric, item.actual)} / {metricValue(item.metric, item.target)}{' '}
                {unitAfter(item.metric)}
              </p>
            </div>
            <ProgressBar pct={item.pct} status={item.status} label={`${item.kpiName}, ${label}`} />
          </>
        )}

        <p className="text-xs text-muted-foreground">
          {formatBusinessDate(item.windowStart, 'short')}
          {item.windowStart === item.windowEnd
            ? ''
            : ` - ${formatBusinessDate(item.windowEnd, 'short')}`}
          {item.nonWorkingDays > 0
            ? `, ${fill(t.ba.perf.daysOff, { n: item.nonWorkingDays })}`
            : ''}
        </p>
      </CardContent>
    </Card>
  );
}

/** The combined score of a group, large, with its colour. */
export function ScoreHeader({ group, title }: { group: EvalGroupDto; title: string }) {
  if (group.score === null || group.scoreStatus === null) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary px-4 py-3">
      <div>
        <p className="text-sm font-medium text-secondary-foreground">{title}</p>
        <p className="num text-3xl font-bold tracking-tight text-secondary-foreground">
          {formatPct(group.score)}
        </p>
      </div>
      <StatusPill status={group.scoreStatus} label={t.ba.perf.status[group.scoreStatus]} />
    </div>
  );
}
