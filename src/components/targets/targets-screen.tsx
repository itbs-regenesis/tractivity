'use client';

import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { z } from 'zod';
import { paceTone } from '@/components/home/progress-ring';
import { ListShell } from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { monthBounds, previousMonth, type YearMonth, yearMonthOf } from '@/domain/dates';
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ProductDto } from '@/lib/api-schemas';
import type { TargetRowDto, targetsListDto } from '@/lib/api-schemas-targets';
import { formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

type ListDto = z.infer<typeof targetsListDto>;
type Edit = {
  revenue: string;
  qty: string;
  items: Array<{ productId: string; qty: string; revenue: string }>;
};

const nextMonth = (month: YearMonth): YearMonth => yearMonthOf(monthBounds(month).end);
const digits = (value: string) => value.replace(/\D/g, '').slice(0, 11);
const toInt = (value: string) => (value === '' ? 0 : Number(value));

/** A labelled whole number input; the label also names the owner for screen readers. */
function NumberField({
  label,
  owner,
  value,
  onChange,
  small = false,
}: {
  label: string;
  owner: string;
  value: string;
  onChange: (value: string) => void;
  small?: boolean;
}) {
  return (
    <div className="grid gap-1">
      <span
        className={small ? 'text-xs text-muted-foreground' : 'text-sm font-medium'}
        aria-hidden="true"
      >
        {label}
      </span>
      <Input
        inputMode="numeric"
        aria-label={`${label}, ${owner}`}
        value={value}
        onChange={(event) => onChange(digits(event.target.value))}
      />
    </div>
  );
}

function editOf(row: TargetRowDto): Edit {
  return {
    revenue: row.set ? String(row.revenue.target) : '',
    qty: row.set ? String(row.qty.target) : '',
    items: row.skus.map((s) => ({
      productId: s.productId,
      qty: String(s.qtyTarget),
      revenue: s.revenueTarget === null ? '' : String(s.revenueTarget),
    })),
  };
}

/** Targets per BA and month (3.2.7): one grid, per SKU rows, copy from last month, attainment. */
export function TargetsScreen() {
  const [month, setMonth] = useState<YearMonth>(() => yearMonthOf(new Date()));
  const state = useAsync(() => api<ListDto>('GET', '/targets', { query: { month } }), [month]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [changed, setChanged] = useState<Set<string>>(() => new Set());
  const dirty = changed.size > 0;
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const products = useAsync(() => apiAll<ProductDto>('/products'), []);

  const data = state.data;
  useEffect(() => {
    if (!data) return;
    setEdits(Object.fromEntries(data.rows.map((row) => [row.userId, editOf(row)])));
    setChanged(new Set());
  }, [data]);

  const shownMonth: YearMonth | null = month;
  const productById = useMemo(
    () => new Map((products.data ?? []).map((p) => [p.id, p])),
    [products.data],
  );

  const change = (userId: string, patch: Partial<Edit>) => {
    setEdits((current) => ({ ...current, [userId]: { ...(current[userId] as Edit), ...patch } }));
    setChanged((current) => new Set(current).add(userId));
    setNotice(null);
  };

  async function save() {
    if (!shownMonth) return;
    setBusy(true);
    setError(null);
    try {
      await api('PUT', '/targets', {
        body: {
          month: shownMonth,
          // only the BAs that were edited: two supervisors must not overwrite each other
          rows: Object.entries(edits)
            .filter(([userId]) => changed.has(userId))
            .map(([userId, edit]) => ({
              userId,
              revenueTarget: toInt(edit.revenue),
              qtyTarget: toInt(edit.qty),
              items: edit.items.map((i) => ({
                productId: i.productId,
                qtyTarget: toInt(i.qty),
                revenueTarget: i.revenue === '' ? null : toInt(i.revenue),
              })),
            })),
        },
      });
      setNotice(t.targets.saved);
      state.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function copyPrevious() {
    if (!shownMonth) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ copied: number }>('POST', '/targets/copy', {
        body: { fromMonth: previousMonth(shownMonth), toMonth: shownMonth },
      });
      setNotice(
        result.copied > 0
          ? t.targets.copied.replace('{n}', formatNumber(result.copied))
          : t.targets.copyNone,
      );
      state.reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t.targets.title}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.targets.prev}
          disabled={!shownMonth || dirty}
          onClick={() => shownMonth && setMonth(previousMonth(shownMonth))}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <p className="min-w-28 text-center text-lg font-semibold tabular-nums" aria-live="polite">
          {shownMonth ?? ''}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.targets.next}
          disabled={!shownMonth || dirty}
          onClick={() => shownMonth && setMonth(nextMonth(shownMonth))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !shownMonth}
          onClick={copyPrevious}
        >
          {t.targets.copyPrev}
        </Button>
        <Button type="button" disabled={busy || !dirty} onClick={save}>
          {t.targets.save}
        </Button>
      </div>
      {dirty && <p className="text-sm text-warning">{t.targets.unsaved}</p>}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      <ListShell
        status={state.status === 'loading' && data ? 'ready' : state.status}
        onRetry={state.reload}
        isEmpty={state.status === 'ready' && (data?.rows.length ?? 0) === 0}
        searching={false}
      >
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {data?.rows.map((row) => {
            const edit = edits[row.userId] ?? editOf(row);
            const tone = paceTone(row.revenue.pace.status);
            const expanded = open[row.userId] === true;
            const used = new Set(edit.items.map((i) => i.productId));
            const available = (products.data ?? []).filter((p) => p.isActive && !used.has(p.id));
            return (
              <li key={row.userId} className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{row.fullName}</p>
                    <p className="text-xs text-muted-foreground">{row.username}</p>
                  </div>
                  {row.set ? (
                    <span
                      className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', tone.badge)}
                    >
                      {t.home.pace[row.revenue.pace.status]}
                    </span>
                  ) : (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {t.targets.notSet}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    label={t.targets.revenueTarget}
                    owner={row.fullName}
                    value={edit.revenue}
                    onChange={(value) => change(row.userId, { revenue: value })}
                  />
                  <NumberField
                    label={t.targets.qtyTarget}
                    owner={row.fullName}
                    value={edit.qty}
                    onChange={(value) => change(row.userId, { qty: value })}
                  />
                </div>

                {row.set && (
                  <div className="grid gap-1">
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-muted"
                      role="img"
                      aria-label={`${t.targets.attainment} ${Math.floor(row.revenue.pace.attainmentBps / 100)}%`}
                    >
                      <div
                        className={cn('h-full', tone.bar)}
                        style={{ width: `${Math.min(100, row.revenue.pace.attainmentBps / 100)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t.targets.achieved} {formatRupiah(row.revenue.achieved)} (
                      {Math.floor(row.revenue.pace.attainmentBps / 100)}%) · {t.targets.gross}{' '}
                      {formatRupiah(row.revenue.gross)} · {formatNumber(row.qty.achieved)} pcs
                    </p>
                  </div>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className="justify-between"
                  aria-expanded={expanded}
                  aria-label={t.targets.expand.replace('{name}', row.fullName)}
                  onClick={() => setOpen((c) => ({ ...c, [row.userId]: !expanded }))}
                >
                  {t.targets.skus} ({formatNumber(edit.items.length)})
                  <ChevronDown
                    className={cn('size-4 transition-transform', expanded && 'rotate-180')}
                    aria-hidden="true"
                  />
                </Button>

                {expanded && (
                  <div className="grid grid-cols-1 gap-2">
                    {edit.items.map((item, index) => {
                      const product = productById.get(item.productId);
                      const name = product?.name ?? item.productId;
                      const patch = (next: Partial<Edit['items'][number]>) =>
                        change(row.userId, {
                          items: edit.items.map((i, n) => (n === index ? { ...i, ...next } : i)),
                        });
                      return (
                        <div
                          key={item.productId}
                          className="grid grid-cols-[1fr_auto] items-end gap-2 rounded-lg border p-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{name}</p>
                            <div className="mt-1 grid grid-cols-2 gap-2">
                              <NumberField
                                small
                                label={t.targets.skuQty}
                                owner={name}
                                value={item.qty}
                                onChange={(value) => patch({ qty: value })}
                              />
                              <NumberField
                                small
                                label={t.targets.skuRevenue}
                                owner={name}
                                value={item.revenue}
                                onChange={(value) => patch({ revenue: value })}
                              />
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`${t.targets.removeSku} ${name}`}
                            onClick={() =>
                              change(row.userId, {
                                items: edit.items.filter((_, n) => n !== index),
                              })
                            }
                          >
                            <X aria-hidden="true" />
                          </Button>
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-2">
                      <NativeSelect
                        aria-label={`${t.targets.pickSku} ${row.fullName}`}
                        value=""
                        onChange={(event) => {
                          if (!event.target.value) return;
                          change(row.userId, {
                            items: [
                              ...edit.items,
                              { productId: event.target.value, qty: '0', revenue: '' },
                            ],
                          });
                        }}
                      >
                        <option value="">{t.targets.addSku}</option>
                        {available.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.skuCode} {p.name}
                          </option>
                        ))}
                      </NativeSelect>
                      <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </ListShell>
    </div>
  );
}
