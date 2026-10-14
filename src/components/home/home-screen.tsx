'use client';

import { Boxes, ClipboardList, Share2 } from 'lucide-react';
import Link from 'next/link';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import type { HomeDto, MetricDto } from '@/lib/api-schemas-targets';
import { formatDate, formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { ProgressRing, paceTone } from './progress-ring';

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** Whole percent from basis points, rounded down so 99,9 never reads as a reached target. */
const percent = (bps: number) => Math.floor(bps / 100);

/** The BA home (3.1.3): today, monthly target rings with pace, SKUs to push, stock and requests. */
export function HomeScreen() {
  const state = useAsync(() => api<HomeDto>('GET', '/home'), []);

  if (state.status === 'loading') {
    return (
      <div
        className="grid grid-cols-1 gap-3"
        role="status"
        aria-busy="true"
        aria-label={t.common.loading}
      >
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
    );
  }
  if (state.status === 'error')
    return <ErrorState title={t.home.loadFailed} onRetry={state.reload} />;
  const home = state.data;

  return (
    <div className="grid grid-cols-1 gap-4">
      <Today home={home} />
      <TargetCard home={home} />
      <Highlights home={home} />
      <Strips home={home} />
      <ShareButton home={home} />
    </div>
  );
}

function Today({ home }: { home: HomeDto }) {
  return (
    <section aria-label={t.home.today} className="rounded-xl border bg-card p-4">
      <h2 className="text-sm font-medium text-muted-foreground">{t.home.today}</h2>
      <p className="text-3xl font-bold tabular-nums" data-testid="today-revenue">
        {formatRupiah(home.today.revenue)}
      </p>
      <p className="text-sm text-muted-foreground tabular-nums">
        {fill(t.home.pieces, { n: formatNumber(home.today.qty) })} ·{' '}
        {fill(t.home.orders, { n: formatNumber(home.today.orders) })}
      </p>
    </section>
  );
}

function metricText(metric: MetricDto, money: boolean): string {
  const value = (n: number) =>
    money ? formatRupiah(n) : fill(t.home.pieces, { n: formatNumber(n) });
  return `${value(metric.achieved)} ${fill(t.home.of, { target: value(metric.target) })}`;
}

function TargetCard({ home }: { home: HomeDto }) {
  const target = home.target;
  if (!target.set) {
    return (
      <section className="rounded-xl border border-dashed bg-card p-4 text-center">
        <h2 className="font-semibold">{t.home.noTarget}</h2>
        <p className="text-sm text-muted-foreground">{t.home.noTargetHint}</p>
      </section>
    );
  }
  const { revenue, qty } = target;
  const pace = revenue.pace;

  let needText: string;
  if (revenue.achieved >= revenue.target) needText = t.home.reached;
  else if (pace.daysLeft === 0) needText = t.home.monthOver;
  else {
    needText = fill(t.home.needPerDay, { amount: formatRupiah(pace.requiredPerDay) });
    if (qty.target > qty.achieved) {
      needText += `, ${fill(t.home.needPerDayQty, { n: formatNumber(qty.pace.requiredPerDay) })}`;
    }
  }

  return (
    <section
      aria-label={t.home.monthTarget}
      className="grid grid-cols-1 gap-4 rounded-xl border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t.home.monthTarget}</h2>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-xs font-medium',
            paceTone(pace.status).badge,
          )}
        >
          {t.home.pace[pace.status]}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <RingBlock label={t.home.revenue} metric={revenue} money />
        <RingBlock label={t.home.qty} metric={qty} money={false} />
      </div>
      <p className="font-medium" data-testid="need-per-day">
        {needText}
      </p>
      {pace.daysLeft > 0 && (
        <p className="text-sm text-muted-foreground">
          {fill(t.home.projection, { pct: formatNumber(percent(pace.projectedBps)) })}
        </p>
      )}
    </section>
  );
}

function RingBlock({ label, metric, money }: { label: string; metric: MetricDto; money: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <ProgressRing
        bps={metric.pace.attainmentBps}
        status={metric.pace.status}
        label={`${label}: ${formatNumber(percent(metric.pace.attainmentBps))}%`}
      />
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs break-words text-muted-foreground tabular-nums">
        {metricText(metric, money)}
      </p>
    </div>
  );
}

function Highlights({ home }: { home: HomeDto }) {
  const behind = home.target.skus
    .filter((s) => s.qtyRemaining > 0)
    .sort((a, b) => b.qtyRemaining - a.qtyRemaining)
    .slice(0, 5);
  if (!home.target.set || home.target.skus.length === 0) return null;
  return (
    <section aria-label={t.home.push} className="rounded-xl border bg-card p-4">
      <h2 className="mb-2 font-semibold">{t.home.push}</h2>
      {behind.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.home.pushNone}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {behind.map((sku) => (
            <li key={sku.productId} className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate">{sku.name}</span>
              <span className="shrink-0 text-sm font-medium tabular-nums">
                {fill(t.home.pushLeft, { n: formatNumber(sku.qtyRemaining) })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Strips({ home }: { home: HomeDto }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <Link
        href="/ba/stok"
        className="flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-2 hover:bg-accent"
      >
        <Boxes className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t.home.lowStock}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {home.lowStock.length === 0
              ? t.home.lowStockNone
              : home.lowStock.map((s) => `${s.name} (${formatNumber(s.onHand)})`).join(', ')}
          </span>
        </span>
      </Link>
      <Link
        href="/ba/permintaan"
        className="flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-2 hover:bg-accent"
      >
        <ClipboardList className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t.requests.mine}</span>
          <span className="block text-sm text-muted-foreground">
            {t.home.requests}: {formatNumber(home.pendingRequests)} · {t.home.toReceive}:{' '}
            {formatNumber(home.toReceive)}
          </span>
        </span>
      </Link>
    </div>
  );
}

/** Opens WhatsApp with the day's summary filled in. No server integration, nothing is sent. */
function ShareButton({ home }: { home: HomeDto }) {
  const { today, target } = home;
  const targetPart = target.set
    ? fill(t.home.shareTarget, {
        target: formatRupiah(target.revenue.target),
        pct: formatNumber(percent(target.revenue.pace.attainmentBps)),
      })
    : '';
  const text = fill(t.home.shareText, {
    date: formatDate(new Date(`${today.date}T12:00:00+07:00`)),
    outlet: home.outletName,
    revenue: formatRupiah(today.revenue),
    qty: formatNumber(today.qty),
    orders: formatNumber(today.orders),
    monthRevenue: formatRupiah(target.revenue.achieved),
    targetPart,
  });
  return (
    <Button asChild variant="outline" size="lg">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Share2 aria-hidden="true" />
        {t.home.share}
      </a>
    </Button>
  );
}
