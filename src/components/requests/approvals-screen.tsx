'use client';

import { useState } from 'react';
import { ListShell } from '@/components/master/parts';
import { Stepper } from '@/components/sell/stepper';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { RequestDto, RequestSummaryDto } from '@/lib/api-schemas-requests';
import { formatDateTime, formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';
import { kindTitle, RequestItems, RequestStatusBadge } from './request-parts';

type Filter = 'pending' | 'all';

/** The supervisor's inbox (3.2.4): pending requests first, approve with edits or reject. */
export function ApprovalsScreen() {
  const [filter, setFilter] = useState<Filter>('pending');
  const [type, setType] = useState('');
  const list = usePagedList<RequestSummaryDto>('/requests', {
    status: filter === 'pending' ? 'pending' : undefined,
    type: type || undefined,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.requests.inbox}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <fieldset aria-label={t.requests.title} className="flex gap-2 border-0 p-0">
          {(
            [
              ['pending', t.requests.filterPending],
              ['all', t.requests.filterAll],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              variant={filter === value ? 'default' : 'outline'}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </Button>
          ))}
        </fieldset>
        <NativeSelect
          aria-label={t.requests.title}
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="w-52"
        >
          <option value="">{t.requests.filterAll}</option>
          {Object.entries(t.requests.kindTitle).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}

      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.status === 'ready' && list.items.length === 0}
        searching={false}
      >
        <ul className="grid grid-cols-1 gap-2">
          {list.items.map((request) => (
            <li key={request.id}>
              <button
                type="button"
                onClick={() => setOpenId(request.id)}
                className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {kindTitle(request.type)} · {request.requestedByName}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {request.outletName} · {formatDateTime(new Date(request.createdAt))}
                  </span>
                </span>
                <RequestStatusBadge status={request.status} />
              </button>
            </li>
          ))}
        </ul>
        {list.hasMore && (
          <Button
            type="button"
            variant="outline"
            disabled={list.loadingMore}
            onClick={() => list.loadMore()}
          >
            {t.history.loadMore}
          </Button>
        )}
      </ListShell>

      <Sheet open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent side="bottom" className="max-h-[92dvh] lg:mx-auto lg:max-w-xl">
          <SheetHeader>
            <SheetTitle>{t.requests.title}</SheetTitle>
            <SheetDescription>{t.requests.inbox}</SheetDescription>
          </SheetHeader>
          {openId && (
            <DecisionPanel
              key={openId}
              requestId={openId}
              onDecided={(message) => {
                setNotice(message);
                setOpenId(null);
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function DecisionPanel({
  requestId,
  onDecided,
}: {
  requestId: string;
  onDecided: (message: string) => void;
}) {
  const state = useAsync(() => api<RequestDto>('GET', `/requests/${requestId}`), [requestId]);
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === 'loading') {
    return <p className="px-4 pb-6 text-muted-foreground">{t.common.loading}</p>;
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="px-4 pb-6 text-danger">
        {describeError(state.error)}
      </p>
    );
  }
  const request = state.data;
  const editable = request.type === 'restock' || request.type === 'return';

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDecided(message);
    } catch (e) {
      setError(describeError(e));
      setRejecting(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pb-6">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">
          {kindTitle(request.type)} · {request.requestedByName}
        </p>
        <RequestStatusBadge status={request.status} />
      </div>
      <p className="text-sm text-muted-foreground">
        {request.outletName} · {formatDateTime(new Date(request.createdAt))}
        {request.receiptNo ? ` · ${t.requests.sale} ${request.receiptNo}` : ''}
      </p>
      {request.note && <p className="text-sm">{request.note}</p>}
      {request.decidedByName && (
        <p className="text-sm text-muted-foreground">
          {t.requests.decidedBy} {request.decidedByName}
          {request.decisionNote ? `: ${request.decisionNote}` : ''}
        </p>
      )}

      {request.status === 'pending' && editable ? (
        <ul className="grid grid-cols-1 gap-2">
          {request.items.map((item) => {
            const requested = item.requestedQty ?? 0;
            const value = edits[item.id] ?? requested;
            return (
              <li key={item.id} className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.requests.requested} {formatNumber(requested)}
                    {item.soldQty !== null &&
                      ` · ${t.requests.sold} ${formatNumber(item.soldQty)} · ${t.requests.returned} ${formatNumber(item.returnedQty ?? 0)}`}
                    {item.condition && ` · ${t.requests.condition[item.condition]}`}
                  </p>
                </div>
                <Stepper
                  value={value}
                  max={request.type === 'return' ? requested : 9_999}
                  name={item.name}
                  onChange={(next) => setEdits((c) => ({ ...c, [item.id]: Math.max(0, next) }))}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <RequestItems type={request.type} items={request.items} />
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {request.status === 'pending' && (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            size="lg"
            disabled={busy}
            onClick={() =>
              run(
                () =>
                  api('POST', `/requests/${request.id}/approve`, {
                    body: {
                      items: Object.entries(edits).map(([itemId, approvedQty]) => ({
                        itemId,
                        approvedQty,
                      })),
                    },
                  }),
                t.requests.approvedDone,
              )
            }
          >
            {t.requests.approve}
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => setRejecting(true)}
          >
            {t.requests.reject}
          </Button>
        </div>
      )}

      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.requests.reject}</DialogTitle>
            <DialogDescription>{kindTitle(request.type)}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2">
            <Label htmlFor="reject-reason">{t.requests.rejectReason}</Label>
            <Input
              id="reject-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={300}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejecting(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={() =>
                run(
                  () =>
                    api('POST', `/requests/${request.id}/reject`, {
                      body: { reason: reason.trim() },
                    }),
                  t.requests.rejectedDone,
                )
              }
            >
              {t.requests.rejectConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
