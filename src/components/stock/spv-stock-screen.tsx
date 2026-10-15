'use client';

import { useState } from 'react';
import { ListShell, SearchBox } from '@/components/master/parts';
import { type PickedRow, ProductRows } from '@/components/requests/request-parts';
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
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto } from '@/lib/api-schemas';
import type { StockListDto } from '@/lib/api-schemas-sales';
import { formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { OpeningWizard } from './opening-wizard';

/** Stock of any outlet for the supervisor, with direct entry (4.7) and the opening count. */
export function SpvStockScreen() {
  const outlets = useAsync(() => apiAll<OutletDto>('/outlets'), []);
  const [outletId, setOutletId] = useState('');
  const [q, setQ] = useState('');
  const stock = useAsync(
    () =>
      outletId
        ? api<StockListDto>('GET', '/stock', { query: { outletId, q } })
        : Promise.resolve(null),
    [outletId, q],
  );
  const [entry, setEntry] = useState<'restock' | 'adjustment' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const data = stock.data;
  return (
    <div className="grid grid-cols-1 gap-4">
      <h2 className="text-xl font-semibold tracking-tight">{t.spvStock.title}</h2>
      <div className="grid gap-2 sm:max-w-md">
        <Label htmlFor="spv-outlet">{t.spvStock.pickOutlet}</Label>
        <NativeSelect
          id="spv-outlet"
          value={outletId}
          onChange={(event) => {
            setOutletId(event.target.value);
            setNotice(null);
          }}
        >
          <option value="">{t.spvStock.pickOutlet}</option>
          {(outlets.data ?? []).map((outlet) => (
            <option key={outlet.id} value={outlet.id}>
              {outlet.name} ({outlet.code})
            </option>
          ))}
        </NativeSelect>
      </div>

      {!outletId && <p className="text-muted-foreground">{t.spvStock.pickHint}</p>}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}

      {outletId && data && !data.initialized && (
        <div className="grid grid-cols-1 gap-3">
          <p className="text-sm text-muted-foreground">{t.spvStock.notCounted}</p>
          <OpeningWizard stock={data} onDone={stock.reload} />
        </div>
      )}

      {outletId && data?.initialized && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => setEntry('restock')}>
              {t.spvStock.directRestock}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEntry('adjustment')}>
              {t.spvStock.directAdjust}
            </Button>
          </div>
          <SearchBox placeholder={t.stock.search} onSearch={setQ} />
          <ListShell
            status={stock.status}
            onRetry={stock.reload}
            isEmpty={data.items.length === 0}
            searching={q !== ''}
          >
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {data.items.map((item) => (
                <li
                  key={item.productId}
                  className="flex min-h-16 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{item.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{item.skuCode}</p>
                  </div>
                  <span
                    className={cn(
                      'text-2xl font-bold tabular-nums',
                      item.onHand < 1 && 'text-danger',
                      item.onHand >= 1 && item.onHand <= data.lowStockThreshold && 'text-warning',
                    )}
                  >
                    {formatNumber(item.onHand)}
                  </span>
                </li>
              ))}
            </ul>
          </ListShell>
          <DirectEntryDialog
            kind={entry}
            stock={data}
            onClose={() => setEntry(null)}
            onDone={() => {
              setEntry(null);
              setNotice(t.spvStock.done);
              stock.reload();
            }}
          />
        </>
      )}
    </div>
  );
}

function DirectEntryDialog({
  kind,
  stock,
  onClose,
  onDone,
}: {
  kind: 'restock' | 'adjustment' | null;
  stock: StockListDto;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<PickedRow[]>([]);
  const [reason, setReason] = useState('');
  const [adjustReason, setAdjustReason] = useState('salah hitung');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!kind) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/stock/direct', {
        body:
          kind === 'restock'
            ? {
                kind,
                outletId: stock.outletId,
                reason: reason.trim(),
                items: rows.map((r) => ({ productId: r.productId, qty: r.qty })),
              }
            : {
                kind,
                outletId: stock.outletId,
                reason: adjustReason,
                ...(reason.trim() && { note: reason.trim() }),
                items: rows.map((r) => ({ productId: r.productId, countedQty: r.qty })),
              },
      });
      setRows([]);
      setReason('');
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const valid = rows.length > 0 && (kind === 'adjustment' || reason.trim().length >= 3);
  return (
    <Dialog open={kind !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {kind === 'adjustment' ? t.spvStock.directAdjust : t.spvStock.directRestock}
          </DialogTitle>
          <DialogDescription>{stock.outletName}</DialogDescription>
        </DialogHeader>
        {kind && (
          <ProductRows
            products={stock.items}
            rows={rows}
            onChange={setRows}
            mode={kind === 'adjustment' ? 'adjustment' : 'restock'}
          />
        )}
        {kind === 'adjustment' && (
          <div className="grid gap-2">
            <Label htmlFor="direct-reason-code">{t.spvStock.reason}</Label>
            <NativeSelect
              id="direct-reason-code"
              value={adjustReason}
              onChange={(event) => setAdjustReason(event.target.value)}
            >
              {Object.entries(t.requests.reason).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="direct-reason">
            {kind === 'adjustment' ? t.requests.note : t.spvStock.reason}
          </Label>
          <Input
            id="direct-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={kind === 'restock' ? t.spvStock.reasonHint : undefined}
            maxLength={300}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={busy || !valid} onClick={submit}>
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
