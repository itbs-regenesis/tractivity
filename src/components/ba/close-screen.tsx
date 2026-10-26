'use client';

import { Sunset } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { useSync } from '@/components/sync/sync-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { newClientUuid } from '@/lib/client-uuid';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { isLocalShift, LOCAL_PREFIX } from '@/lib/offline/pending';
import { CountList, type Counts, countedCount, toCountLines } from './count-list';
import { StickyAction } from './sticky-action';
import { useToday } from './use-today';

/**
 * End of the work day. The count starts empty on purpose: a closing count that is pre filled with
 * what the sales say would always agree with them and could never show a difference.
 */
export function CloseScreen({ shiftId }: { shiftId?: string | undefined }) {
  const router = useRouter();
  const { enqueue } = useSync();
  const { status, today, reload } = useToday();
  const [counts, setCounts] = useState<Counts>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'loading') {
    return (
      <div className="grid gap-3" role="status" aria-busy="true" aria-label={t.common.loading}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }
  if (status === 'error' || !today) return <ErrorState onRetry={reload} />;

  const stale = today.staleShift;
  const target =
    stale !== null && shiftId !== undefined && stale.id === shiftId ? stale : today.shift;
  if (target?.status !== 'OPEN') {
    return <EmptyState icon={Sunset} title={t.ba.close.noShift} body={t.ba.today.closedBody} />;
  }

  const products = today.catalogue;
  const total = products.length;
  const done = countedCount(products, counts);

  function fillRest() {
    if (!window.confirm(t.ba.count.fillRestConfirm)) return;
    setCounts((c) => Object.fromEntries(products.map((p) => [p.id, c[p.id] ?? 0])));
  }

  async function save() {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    const clientUuid = newClientUuid();
    const local = isLocalShift(target);
    const outcome = await enqueue({
      id: clientUuid,
      kind: 'close',
      payload: {
        clientUuid,
        shiftId: local ? null : target.id,
        openUuid: local ? target.id.slice(LOCAL_PREFIX.length) : null,
        clientTime: new Date().toISOString(),
        counts: toCountLines(products, counts),
      },
    });
    if (outcome.state === 'failed') {
      setError(outcome.message);
      setConfirming(false);
      setBusy(false);
      return;
    }
    router.replace('/ba');
  }

  return (
    <div className="grid gap-4 pb-32">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.ba.close.title}</h1>
        <p className="text-sm text-muted-foreground">{t.ba.close.hint}</p>
      </header>
      <div>
        <Button type="button" variant="outline" onClick={fillRest}>
          {t.ba.count.fillRest}
        </Button>
      </div>
      <CountList
        products={products}
        counts={counts}
        max={today.limits.maxStockQty}
        onChange={(productId, qty) => setCounts((c) => ({ ...c, [productId]: qty }))}
      />
      <StickyAction>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <p className="num text-center text-xs text-muted-foreground">
          {done < total ? fill(t.ba.count.progress, { done, total }) : t.ba.close.confirmTitle}
        </p>
        <Button size="lg" disabled={busy || done < total} onClick={() => setConfirming(true)}>
          {t.ba.close.save}
        </Button>
      </StickyAction>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.ba.close.confirmTitle}</DialogTitle>
            <DialogDescription>{t.ba.close.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              {t.common.cancel}
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy ? t.common.saving : t.ba.close.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
