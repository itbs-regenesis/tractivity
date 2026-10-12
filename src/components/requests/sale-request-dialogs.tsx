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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { SaleDto } from '@/lib/api-schemas-sales';
import { id as t } from '@/lib/i18n/id';

/** The BA asks a supervisor to void a sale that is past the window for doing it themselves. */
export function VoidRequestDialog({
  sale,
  open,
  onOpenChange,
  onDone,
}: {
  sale: SaleDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/requests', {
        body: { type: 'void', orderId: sale.id, reason: reason.trim() },
      });
      onOpenChange(false);
      onDone(t.requests.submitted);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.requests.newVoid}</DialogTitle>
          <DialogDescription>{sale.receiptNo}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-2">
          <Label htmlFor="void-request-reason">{t.history.voidReasonLabel}</Label>
          <Input
            id="void-request-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={busy || reason.trim().length < 3} onClick={submit}>
            {t.requests.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A customer brings units back: pick lines and quantities, and whether they can be sold again. */
export function ReturnRequestDialog({
  sale,
  open,
  onOpenChange,
  onDone,
}: {
  sale: SaleDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const lines = sale.lines.filter((line) => !line.isGift);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [condition, setCondition] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = lines.filter((line) => (qty[line.id] ?? 0) > 0);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/requests', {
        body: {
          type: 'return',
          orderId: sale.id,
          items: chosen.map((line) => ({
            orderLineId: line.id,
            qty: qty[line.id],
            condition: condition[line.id] ?? 'resalable',
          })),
        },
      });
      onOpenChange(false);
      onDone(t.requests.submitted);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.requests.newReturn}</DialogTitle>
          <DialogDescription>{sale.receiptNo}</DialogDescription>
        </DialogHeader>
        <ul className="grid grid-cols-1 gap-3">
          {lines.map((line) => (
            <li key={line.id} className="grid grid-cols-1 gap-2 rounded-xl border p-3">
              <p className="font-medium">
                {line.name}{' '}
                <span className="text-sm text-muted-foreground">
                  ({t.requests.sold} {line.qty})
                </span>
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stepper
                  value={qty[line.id] ?? 0}
                  max={line.qty}
                  name={line.name}
                  onChange={(next) => setQty((c) => ({ ...c, [line.id]: Math.max(0, next) }))}
                />
                <NativeSelect
                  aria-label={`${t.requests.condition_label} ${line.name}`}
                  value={condition[line.id] ?? 'resalable'}
                  onChange={(event) =>
                    setCondition((c) => ({ ...c, [line.id]: event.target.value }))
                  }
                  className="w-40"
                >
                  <option value="resalable">{t.requests.condition.resalable}</option>
                  <option value="damaged">{t.requests.condition.damaged}</option>
                </NativeSelect>
              </div>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={busy || chosen.length === 0} onClick={submit}>
            {t.requests.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
