'use client';

import { useState } from 'react';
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
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { StockListDto } from '@/lib/api-schemas-sales';
import { formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';

/**
 * The one time opening count (3.1.5, 4.3): every SKU prefilled at the default (6), the BA
 * counts the shelf and changes what differs, then confirms. After that it is locked for good.
 */
export function OpeningWizard({ stock, onDone }: { stock: StockListDto; onDone: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(stock.items.map((item) => [item.productId, stock.defaultOpeningQty])),
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const units = Object.values(counts).reduce((sum, qty) => sum + qty, 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/stock/opening', {
        body: {
          outletId: stock.outletId,
          counts: stock.items.map((item) => ({
            productId: item.productId,
            countedQty: counts[item.productId] ?? 0,
          })),
        },
      });
      setConfirming(false);
      onDone();
    } catch (e) {
      setError(describeError(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.stock.wizardTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {t.stock.wizardBody.replace('{n}', formatNumber(stock.defaultOpeningQty))}
        </p>
        <p className="text-sm font-medium">{stock.outletName}</p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      <ul className="grid grid-cols-1 gap-2">
        {stock.items.map((item) => (
          <li
            key={item.productId}
            className="flex min-h-16 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2"
          >
            <div className="min-w-0">
              <p className="truncate font-semibold">{item.name}</p>
              <p className="truncate text-sm text-muted-foreground">{item.skuCode}</p>
            </div>
            <Stepper
              value={counts[item.productId] ?? 0}
              max={99_999}
              name={item.name}
              onChange={(next) =>
                setCounts((current) => ({ ...current, [item.productId]: Math.max(0, next) }))
              }
            />
          </li>
        ))}
      </ul>

      <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-xl px-4">
        <Button
          type="button"
          size="lg"
          className="w-full justify-between shadow-lg"
          onClick={() => setConfirming(true)}
        >
          <span>{t.stock.wizardReview}</span>
          <span className="tabular-nums">
            {t.stock.wizardTotal
              .replace('{skus}', formatNumber(stock.items.length))
              .replace('{units}', formatNumber(units))}
          </span>
        </Button>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.stock.wizardConfirmTitle}</DialogTitle>
            <DialogDescription>{t.stock.wizardConfirmBody}</DialogDescription>
          </DialogHeader>
          <p className="font-semibold tabular-nums">
            {t.stock.wizardTotal
              .replace('{skus}', formatNumber(stock.items.length))
              .replace('{units}', formatNumber(units))}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              {t.common.cancel}
            </Button>
            <Button type="button" disabled={busy} onClick={save}>
              {t.stock.wizardConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
