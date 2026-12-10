import type { EvalGroupDto, EvalItemDto } from '@/lib/api-schemas-kpi';
import { formatBusinessDate, formatPct } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';
import { metricValue, unitAfter } from './kpi-progress';
import { ProgressBar, type Status, StatusPill } from './status-pill';

const TEXT: Record<Status, string> = {
  green: 'text-success',
  yellow: 'text-warning',
  red: 'text-danger',
};

/**
 * The combined score as the first thing on the screen: the figure in large type, its status in
 * colour, icon and words, and a track that shows where the red and green thresholds are, so the
 * DA sees how far to the next colour and not only the colour.
 */
export function ScoreHero({
  group,
  thresholds,
  title,
}: {
  group: EvalGroupDto;
  thresholds: { redBelow: number; greenFrom: number };
  title: string;
}) {
  if (group.score === null || group.scoreStatus === null) return null;
  const status = group.scoreStatus;
  const scale = Math.max(thresholds.greenFrom * 1.25, group.score, 100);
  const at = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
  return (
    <section
      aria-label={title}
      className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 clay"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p
            className={cn(
              'num text-4xl font-bold tracking-tight min-[360px]:text-5xl',
              TEXT[status],
            )}
          >
            {formatPct(group.score)}
          </p>
        </div>
        <StatusPill status={status} label={t.ba.perf.status[status]} />
      </div>
      <div className="grid gap-1.5">
        <div
          className="relative h-3 rounded-full bg-muted"
          role="img"
          aria-label={`${title} ${formatPct(group.score)}`}
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-500 ease-out',
              status === 'green' ? 'bg-success' : status === 'yellow' ? 'bg-warning' : 'bg-danger',
            )}
            style={{ width: at(group.score) }}
          />
          {[thresholds.redBelow, thresholds.greenFrom].map((mark) => (
            <span
              key={mark}
              aria-hidden="true"
              className="absolute top-[-3px] h-[18px] w-0.5 rounded-full bg-foreground/50"
              style={{ left: at(mark) }}
            />
          ))}
        </div>
        <div className="num relative h-4 text-xs text-muted-foreground" aria-hidden="true">
          <span className="absolute -translate-x-1/2" style={{ left: at(thresholds.redBelow) }}>
            {thresholds.redBelow}%
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: at(thresholds.greenFrom) }}>
            {thresholds.greenFrom}%
          </span>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t.ba.perf.scoreHint}</p>
    </section>
  );
}

/** One KPI as a compact row: name, the figure against its target, the bar, the window. */
export function KpiRow({ item }: { item: EvalItemDto }) {
  const done = item.target !== null && item.pct !== null && item.status !== null;
  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base leading-snug font-semibold">{item.kpiName}</h3>
          <p className="text-xs text-muted-foreground">
            {t.kpi.metric[item.metric]}
            {item.outletName ? `, ${fill(t.ba.perf.onlyOutlet, { outlet: item.outletName })}` : ''}
          </p>
        </div>
        {done && item.status ? (
          <p className={cn('num shrink-0 text-2xl font-bold', TEXT[item.status])}>
            {formatPct(item.pct as number)}
          </p>
        ) : null}
      </div>
      {done && item.status ? (
        <>
          <ProgressBar
            pct={item.pct as number}
            status={item.status}
            label={`${item.kpiName}, ${t.kpi.status[item.status]}`}
          />
          <p className="num flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <span>
              <span className="font-semibold">{metricValue(item.metric, item.actual)}</span>
              <span className="text-muted-foreground">
                {' / '}
                {metricValue(item.metric, item.target as number)} {unitAfter(item.metric)}
              </span>
            </span>
            <StatusPill status={item.status} label={t.ba.perf.status[item.status]} />
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t.ba.perf.noWorkingDay}</p>
      )}
      <p className="text-xs text-muted-foreground">
        {formatBusinessDate(item.windowStart, 'short')}
        {item.windowStart === item.windowEnd
          ? ''
          : ` - ${formatBusinessDate(item.windowEnd, 'short')}`}
        {item.nonWorkingDays > 0 ? `, ${fill(t.ba.perf.daysOff, { n: item.nonWorkingDays })}` : ''}
      </p>
    </li>
  );
}
