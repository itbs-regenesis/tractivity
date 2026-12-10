'use client';

import {
  CalendarOff,
  ChevronRight,
  ClipboardCheck,
  MapPinOff,
  ShoppingBasket,
  Sunrise,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EventsToday } from '@/components/events/events-today';
import { KpiItemCard, ScoreHeader } from '@/components/kpi/kpi-progress';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { WORK_SHIFTS } from '@/domain/work-shift';
import { api } from '@/lib/api-client';
import type { TrafficTodayDto } from '@/lib/api-schemas-field';
import type { PerformanceDto } from '@/lib/api-schemas-kpi';
import { formatBusinessDate, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { isLocalShift } from '@/lib/offline/pending';
import { useIdentity } from './identity';
import { useToday } from './use-today';

function Loading() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true" aria-label={t.common.loading}>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-secondary px-4 py-3">
      <p className="text-xs font-medium text-secondary-foreground">{label}</p>
      <p className="num text-3xl font-bold tracking-tight text-secondary-foreground">
        {formatNumber(value)}
      </p>
    </div>
  );
}

export function TodayScreen() {
  const { fullName } = useIdentity();
  const { status, today, offline, reload } = useToday();
  const [performance, setPerformance] = useState<PerformanceDto | null>(null);
  const [traffic, setTraffic] = useState<TrafficTodayDto | null>(null);

  const shiftOpen = today?.shift?.status === 'OPEN';
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload the figures after every sale
  useEffect(() => {
    if (!today?.shift) return;
    api<PerformanceDto>('GET', '/performance')
      .then(setPerformance)
      .catch(() => setPerformance(null));
  }, [today?.shift?.id, today?.units, today?.shift]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the traffic card follows the work day
  useEffect(() => {
    if (!today?.shift || isLocalShift(today.shift)) return;
    api<TrafficTodayDto>('GET', '/traffic/today')
      .then(setTraffic)
      .catch(() => setTraffic(null));
  }, [today?.shift?.id]);

  if (status === 'loading') return <Loading />;
  if (status === 'error' || !today) {
    return <ErrorState title={t.ba.today.loadFailed} onRetry={reload} />;
  }

  const firstName = fullName.split(' ')[0] ?? fullName;
  const greeting = (
    <PageHeader
      title={fill(t.ba.today.greeting, { name: firstName })}
      description={formatBusinessDate(today.businessDate)}
    />
  );

  if (!today.region) {
    return (
      <div className="grid gap-6">
        {greeting}
        <EmptyState
          icon={MapPinOff}
          title={t.ba.today.noRegionTitle}
          body={t.ba.today.noRegionBody}
        />
      </div>
    );
  }

  const shift = today.shift;
  const todayCards = performance?.daily.items ?? [];

  return (
    <div className="grid gap-5">
      {greeting}
      {offline ? (
        <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          {t.ba.today.offlineNote}
        </p>
      ) : null}

      <EventsToday date={today.businessDate} />

      {today.staleShift ? (
        <Card className="gap-2 border-warning py-4">
          <CardContent className="grid gap-2 px-4">
            <p className="font-semibold">
              {fill(t.ba.today.staleTitle, {
                date: formatBusinessDate(today.staleShift.businessDate, 'short'),
              })}
            </p>
            <p className="text-sm text-muted-foreground">{t.ba.today.staleBody}</p>
            <Button asChild variant="outline">
              <Link href={`/ba/selesai?shift=${today.staleShift.id}`}>
                {t.ba.today.staleAction}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!shift && today.dayOff ? (
        <EmptyState
          icon={CalendarOff}
          title={t.ba.today.dayOffTitle}
          body={fill(t.ba.today.dayOffBody, { reason: today.dayOff.reason })}
          action={
            <Button asChild size="lg" variant="outline">
              <Link href="/ba/mulai">{t.ba.today.dayOffStillWork}</Link>
            </Button>
          }
        />
      ) : !shift ? (
        <EmptyState
          icon={Sunrise}
          title={t.ba.today.startTitle}
          body={t.ba.today.startBody}
          action={
            <Button asChild size="lg">
              <Link href="/ba/mulai">{t.ba.today.start}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {today.dayOff ? (
            <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-sm">
              {t.ba.today.dayOffWorked}
            </p>
          ) : null}
          <section className="grid gap-3" aria-label={t.ba.today.title}>
            <p className="text-sm text-muted-foreground">
              {isLocalShift(shift)
                ? shift.workShift
                  ? fill(t.ba.today.openedLocalShift, {
                      outlet: shift.outletName,
                      shift: WORK_SHIFTS[shift.workShift].label,
                    })
                  : fill(t.ba.today.openedLocal, { outlet: shift.outletName })
                : shift.workShift
                  ? fill(t.ba.today.openedAtShift, {
                      time: formatTime(new Date(shift.openedAt)),
                      outlet: shift.outletName,
                      shift: WORK_SHIFTS[shift.workShift].label,
                    })
                  : fill(t.ba.today.openedAt, {
                      time: formatTime(new Date(shift.openedAt)),
                      outlet: shift.outletName,
                    })}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Stat label={t.ba.today.units} value={today.units} />
              <Stat label={t.ba.today.transactions} value={today.transactions} />
            </div>
          </section>

          {shiftOpen ? (
            <div className="grid gap-3">
              <Button asChild size="lg" className="h-16 text-lg">
                <Link href="/ba/jual">
                  <ShoppingBasket className="size-6" aria-hidden="true" />
                  {t.ba.today.sell}
                </Link>
              </Button>
              <Link
                href="/ba/traffic"
                className="flex min-h-16 items-center gap-3 rounded-2xl bg-card px-4 py-3 clay-flat clay-interactive"
              >
                <Users className="size-6 shrink-0 text-primary-text" aria-hidden="true" />
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">{t.ba.traffic.card}</span>
                  <span className="num truncate text-xs text-muted-foreground">
                    {traffic?.current
                      ? fill(t.ba.traffic.cardFilled, {
                          visitors: formatNumber(traffic.current.visitors),
                          approached: formatNumber(traffic.current.approached),
                        })
                      : t.ba.traffic.cardEmpty}
                  </span>
                </span>
                <ChevronRight
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
              <Button asChild size="lg" variant="outline">
                <Link href="/ba/selesai">
                  <ClipboardCheck className="size-5" aria-hidden="true" />
                  {t.ba.today.finish}
                </Link>
              </Button>
            </div>
          ) : (
            <EmptyState
              icon={ClipboardCheck}
              title={t.ba.today.closedTitle}
              body={t.ba.today.closedBody}
            />
          )}

          <section className="grid gap-3" aria-labelledby="perf-heading">
            <div className="flex items-center justify-between">
              <h2 id="perf-heading" className="text-lg font-semibold">
                {t.ba.today.performance}
              </h2>
              <Link
                href="/ba/performa"
                className="inline-flex min-h-12 items-center gap-1 text-sm font-medium text-primary-text"
              >
                {t.ba.today.seeAll}
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            {performance ? (
              todayCards.length > 0 ? (
                <>
                  <ScoreHeader group={performance.daily} title={t.ba.today.scoreToday} />
                  <div className="grid gap-3">
                    {todayCards.map((item) => (
                      <KpiItemCard key={item.seriesId + (item.outletId ?? '')} item={item} />
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t.ba.today.noTargets}</p>
              )
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
