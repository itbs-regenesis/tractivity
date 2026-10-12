'use client';

import { Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Stepper } from '@/components/sell/stepper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { RequestItemDto } from '@/lib/api-schemas-requests';
import { formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-warning-soft text-warning',
  approved: 'bg-success-soft text-success',
  received: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-danger',
  cancelled: 'bg-muted text-muted-foreground',
};

export function RequestStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        STATUS_STYLE[status] ?? 'bg-muted text-muted-foreground',
      )}
    >
      {t.requests.status[status as keyof typeof t.requests.status] ?? status}
    </span>
  );
}

export const kindTitle = (type: string) =>
  t.requests.kindTitle[type as keyof typeof t.requests.kindTitle] ?? type;

/** Read only list of what a request is about, with the numbers that matter for its type. */
export function RequestItems({ type, items }: { type: string; items: RequestItemDto[] }) {
  return (
    <ul className="grid grid-cols-1 gap-2">
      {items.map((item) => (
        <li key={item.id} className="rounded-xl border bg-card px-3 py-2">
          <p className="truncate font-medium">{item.name}</p>
          <p className="text-xs text-muted-foreground">{item.skuCode}</p>
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
            {type === 'adjustment' ? (
              <>
                <Pair label={t.requests.counted} value={item.countedQty} />
                {item.currentOnHand !== null && (
                  <Pair label={t.requests.onHandNow} value={item.currentOnHand} />
                )}
                {item.delta !== null && (
                  <Pair label={t.requests.delta} value={signed(item.delta)} />
                )}
                {item.reasonCode && (
                  <Pair
                    label={t.requests.reasonLabel}
                    value={t.requests.reason[item.reasonCode as keyof typeof t.requests.reason]}
                  />
                )}
              </>
            ) : (
              <>
                <Pair label={t.requests.requested} value={item.requestedQty} />
                {item.approvedQty !== null && (
                  <Pair label={t.requests.approved} value={item.approvedQty} />
                )}
                {item.receivedQty !== null && (
                  <Pair label={t.requests.received} value={item.receivedQty} />
                )}
              </>
            )}
            {item.condition && (
              <Pair
                label={t.requests.condition_label}
                value={t.requests.condition[item.condition]}
              />
            )}
            {item.refundAmount !== null && (
              <Pair label={t.requests.refund} value={formatRupiah(item.refundAmount)} />
            )}
          </dl>
        </li>
      ))}
    </ul>
  );
}

function Pair({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="flex gap-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{typeof value === 'number' ? formatNumber(value) : value}</dd>
    </div>
  );
}

function signed(value: number): string {
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value);
}

export type PickableProduct = { productId: string; skuCode: string; name: string; onHand: number };
export type PickedRow = { productId: string; qty: number; reason: string };

/**
 * Search, pick products and set a number for each. `mode` decides what the number means: how many
 * to ask for (restock) or what was counted on the shelf (adjustment, with a reason per row).
 */
export function ProductRows({
  products,
  rows,
  onChange,
  mode,
}: {
  products: PickableProduct[];
  rows: PickedRow[];
  onChange: (rows: PickedRow[]) => void;
  mode: 'restock' | 'adjustment';
}) {
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(products.map((p) => [p.productId, p])), [products]);
  const picked = new Set(rows.map((r) => r.productId));
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter(
        (p) =>
          !picked.has(p.productId) &&
          (p.name.toLowerCase().includes(needle) || p.skuCode.toLowerCase().includes(needle)),
      )
      .slice(0, 6);
  }, [products, query, picked]);

  const update = (productId: string, patch: Partial<PickedRow>) =>
    onChange(rows.map((r) => (r.productId === productId ? { ...r, ...patch } : r)));

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-1 gap-2">
        <label htmlFor="pick-product" className="text-sm font-medium">
          {t.requests.pickProducts}
        </label>
        <Input
          id="pick-product"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.stock.search}
          autoComplete="off"
        />
        {matches.length > 0 && (
          <ul className="grid grid-cols-1 gap-1">
            {matches.map((p) => (
              <li key={p.productId}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([
                      ...rows,
                      {
                        productId: p.productId,
                        qty: mode === 'adjustment' ? p.onHand : 1,
                        reason: 'salah hitung',
                      },
                    ]);
                    setQuery('');
                  }}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border px-3 text-left hover:bg-accent"
                >
                  <span className="min-w-0 truncate">
                    {p.name} <span className="text-muted-foreground">({p.skuCode})</span>
                  </span>
                  <Plus className="size-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">{t.requests.addProduct}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.requests.noItems}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {rows.map((row) => {
            const product = byId.get(row.productId);
            const name = product?.name ?? row.productId;
            return (
              <li
                key={row.productId}
                className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{name}</p>
                    <p className="text-xs text-muted-foreground">
                      {product?.skuCode} · {t.requests.onHandNow}{' '}
                      {formatNumber(product?.onHand ?? 0)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t.sell.remove.replace('{name}', name)}
                    onClick={() => onChange(rows.filter((r) => r.productId !== row.productId))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Stepper
                    value={row.qty}
                    max={mode === 'adjustment' ? 99_999 : 9_999}
                    name={name}
                    onChange={(next) =>
                      update(row.productId, { qty: Math.max(mode === 'restock' ? 1 : 0, next) })
                    }
                  />
                  {mode === 'adjustment' && (
                    <NativeSelect
                      aria-label={`${t.requests.reasonLabel} ${name}`}
                      value={row.reason}
                      onChange={(event) => update(row.productId, { reason: event.target.value })}
                      className="w-44"
                    >
                      {Object.entries(t.requests.reason).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
