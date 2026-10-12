'use client';

import { useState } from 'react';
import { ListShell } from '@/components/master/parts';
import { Stepper } from '@/components/sell/stepper';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { RequestDto, RequestSummaryDto } from '@/lib/api-schemas-requests';
import type { StockListDto } from '@/lib/api-schemas-sales';
import { formatDateTime, formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { usePagedList } from '@/lib/use-paged-list';
import {
  kindTitle,
  type PickedRow,
  ProductRows,
  RequestItems,
  RequestStatusBadge,
} from './request-parts';

const NO_QUERY = {};

/** "Permintaan saya" (3.1.8): filed requests with their state, new restock and adjustment forms. */
export function BaRequestsScreen() {
  const list = usePagedList<RequestSummaryDto>('/requests', NO_QUERY);
  const [creating, setCreating] = useState<'restock' | 'adjustment' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.requests.mine}</h1>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" onClick={() => setCreating('restock')}>
          {t.requests.newRestock}
        </Button>
        <Button type="button" variant="outline" onClick={() => setCreating('adjustment')}>
          {t.requests.newAdjustment}
        </Button>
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
                  <span className="block truncate font-semibold">{kindTitle(request.type)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {formatDateTime(new Date(request.createdAt))} ·{' '}
                    {formatNumber(request.itemCount)} {t.sell.items.replace('{n} ', '')}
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

      <NewRequestSheet
        kind={creating}
        onClose={() => setCreating(null)}
        onCreated={() => {
          setCreating(null);
          setNotice(t.requests.submitted);
          list.reload();
        }}
      />
      <RequestDetailSheet
        requestId={openId}
        onClose={() => setOpenId(null)}
        onChanged={(message) => {
          setNotice(message);
          list.reload();
        }}
      />
    </div>
  );
}

function NewRequestSheet({
  kind,
  onClose,
  onCreated,
}: {
  kind: 'restock' | 'adjustment' | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  return (
    <Sheet open={kind !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh]">
        <SheetHeader>
          <SheetTitle>
            {kind === 'adjustment' ? t.requests.newAdjustment : t.requests.newRestock}
          </SheetTitle>
          <SheetDescription>{t.requests.pickProducts}</SheetDescription>
        </SheetHeader>
        {kind && <NewRequestForm key={kind} kind={kind} onCreated={onCreated} />}
      </SheetContent>
    </Sheet>
  );
}

function NewRequestForm({
  kind,
  onCreated,
}: {
  kind: 'restock' | 'adjustment';
  onCreated: () => void;
}) {
  const stock = useAsync(() => api<StockListDto>('GET', '/stock'), []);
  const [rows, setRows] = useState<PickedRow[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (stock.status === 'loading') {
    return <p className="px-4 pb-6 text-muted-foreground">{t.common.loading}</p>;
  }
  if (stock.status === 'error') {
    return (
      <p role="alert" className="px-4 pb-6 text-danger">
        {describeError(stock.error)}
      </p>
    );
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/requests', {
        body:
          kind === 'restock'
            ? {
                type: 'restock',
                items: rows.map((r) => ({ productId: r.productId, qty: r.qty })),
                ...(note.trim() && { note: note.trim() }),
              }
            : {
                type: 'adjustment',
                items: rows.map((r) => ({
                  productId: r.productId,
                  countedQty: r.qty,
                  reason: r.reason,
                })),
                ...(note.trim() && { note: note.trim() }),
              },
      });
      onCreated();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pb-6">
      <ProductRows products={stock.data.items} rows={rows} onChange={setRows} mode={kind} />
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor="request-note">{t.requests.note}</Label>
        <Textarea
          id="request-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={300}
          rows={2}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <Button type="button" size="lg" disabled={busy || rows.length === 0} onClick={submit}>
        {t.requests.submit}
      </Button>
    </div>
  );
}

function RequestDetailSheet({
  requestId,
  onClose,
  onChanged,
}: {
  requestId: string | null;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  return (
    <Sheet open={requestId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh]">
        <SheetHeader>
          <SheetTitle>{t.requests.title}</SheetTitle>
          <SheetDescription>{t.requests.mine}</SheetDescription>
        </SheetHeader>
        {requestId && (
          <RequestDetail
            key={requestId}
            requestId={requestId}
            onChanged={(message) => {
              onChanged(message);
              onClose();
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function RequestDetail({
  requestId,
  onChanged,
}: {
  requestId: string;
  onChanged: (message: string) => void;
}) {
  const state = useAsync(() => api<RequestDto>('GET', `/requests/${requestId}`), [requestId]);
  const [received, setReceived] = useState<Record<string, number>>({});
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
  const canReceive = request.type === 'restock' && request.status === 'approved';

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged(message);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pb-6">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">{kindTitle(request.type)}</p>
        <RequestStatusBadge status={request.status} />
      </div>
      <p className="text-sm text-muted-foreground">
        {request.outletName} · {formatDateTime(new Date(request.createdAt))}
        {request.receiptNo ? ` · ${request.receiptNo}` : ''}
      </p>
      {request.note && <p className="text-sm">{request.note}</p>}
      {request.status === 'rejected' && request.decisionNote && (
        <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
          {request.decisionNote}
        </p>
      )}

      {canReceive ? (
        <div className="grid grid-cols-1 gap-3">
          <p className="text-sm text-muted-foreground">{t.requests.receiveHint}</p>
          <ul className="grid grid-cols-1 gap-2">
            {request.items.map((item) => {
              const value = received[item.id] ?? item.approvedQty ?? 0;
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.requests.approved} {formatNumber(item.approvedQty ?? 0)}
                    </p>
                  </div>
                  <Stepper
                    value={value}
                    max={9_999}
                    name={item.name}
                    onChange={(next) =>
                      setReceived((c) => ({ ...c, [item.id]: Math.max(0, next) }))
                    }
                  />
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            size="lg"
            disabled={busy}
            onClick={() =>
              run(
                () =>
                  api('POST', `/requests/${request.id}/receive`, {
                    body: {
                      items: request.items.map((item) => ({
                        itemId: item.id,
                        receivedQty: received[item.id] ?? item.approvedQty ?? 0,
                      })),
                    },
                  }),
                t.requests.receivedDone,
              )
            }
          >
            {t.requests.receiveConfirm}
          </Button>
        </div>
      ) : (
        <RequestItems type={request.type} items={request.items} />
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {request.status === 'pending' && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            run(() => api('POST', `/requests/${request.id}/cancel`), t.requests.cancelled)
          }
        >
          {t.requests.cancel}
        </Button>
      )}
    </div>
  );
}
