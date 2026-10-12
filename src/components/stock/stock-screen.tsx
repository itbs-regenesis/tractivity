'use client';

import { useState } from 'react';
import { ListShell, SearchBox } from '@/components/master/parts';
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
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { StockItemDto, StockListDto } from '@/lib/api-schemas-sales';
import { formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import { OpeningWizard } from './opening-wizard';

type Filter = 'all' | 'low' | 'out';

/** Stock on hand of the BA's active outlet (3.1.6), or the one time opening count if not done yet. */
export function StockScreen() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const state = useAsync(
    () => api<StockListDto>('GET', '/stock', { query: { q, filter } }),
    [q, filter],
  );
  const [countFor, setCountFor] = useState<StockItemDto | null>(null);

  const data = state.data;
  if (data && !data.initialized) {
    return <OpeningWizard stock={data} onDone={state.reload} />;
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.stock.title}</h1>
        {data && (
          <p className="text-sm text-muted-foreground">
            {t.stock.outletLabel} {data.outletName}
          </p>
        )}
      </div>
      <SearchBox placeholder={t.stock.search} onSearch={setQ} />
      <fieldset aria-label={t.stock.filters} className="flex gap-2 border-0 p-0">
        {(
          [
            ['all', t.stock.filterAll],
            ['low', t.stock.filterLow],
            ['out', t.stock.filterOut],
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

      <ListShell
        status={state.status === 'loading' && data ? 'ready' : state.status}
        onRetry={state.reload}
        isEmpty={state.status === 'ready' && (data?.items.length ?? 0) === 0}
        searching={q !== '' || filter !== 'all'}
      >
        <ul className="grid grid-cols-1 gap-2">
          {data?.items.map((item) => {
            const out = item.onHand < 1;
            const low = !out && item.onHand <= data.lowStockThreshold;
            return (
              <li
                key={item.productId}
                className="flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{item.skuCode}</p>
                  {!item.skuInitialized && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => setCountFor(item)}
                    >
                      {t.stock.skuCount}
                    </Button>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={cn(
                      'text-2xl font-bold tabular-nums',
                      out && 'text-danger',
                      low && 'text-warning',
                    )}
                  >
                    {formatNumber(item.onHand)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {out ? t.stock.out : low ? t.stock.low : t.stock.onHand}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </ListShell>

      {data && (
        <SkuCountDialog
          item={countFor}
          outletId={data.outletId}
          onClose={() => setCountFor(null)}
          onSaved={() => {
            setCountFor(null);
            state.reload();
          }}
        />
      )}
    </div>
  );
}

function SkuCountDialog({
  item,
  outletId,
  onClose,
  onSaved,
}: {
  item: StockItemDto | null;
  outletId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [qty, setQty] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/stock/opening/sku', {
        body: { outletId, productId: item.productId, countedQty: Number(qty) },
      });
      onSaved();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const valid = /^\d{1,5}$/.test(qty);
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.stock.skuTitle}</DialogTitle>
          <DialogDescription>
            {item?.name}. {t.stock.skuHint}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-2">
          <Label htmlFor="sku-qty">{t.stock.skuQty}</Label>
          <Input
            id="sku-qty"
            inputMode="numeric"
            value={qty}
            onChange={(event) => setQty(event.target.value)}
            aria-invalid={!valid}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={!valid || busy} onClick={save}>
            {t.stock.skuSave}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
