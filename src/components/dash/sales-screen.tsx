'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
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
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type { BusinessDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ProductDto } from '@/lib/api-schemas';
import type { SaleDto, ShiftDetailDto, ShiftListItemDto } from '@/lib/api-schemas-work';
import { formatBusinessDate, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { FilterBar } from './filter-bar';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';
import { filterQuery, useFilters } from './use-filters';

type Line = { productId: string; qty: number };

/** Product lines for a sale: pick a product, give a quantity, add more rows. */
function LinesEditor({
  products,
  lines,
  onChange,
}: {
  products: ProductDto[];
  lines: Line[];
  onChange: (lines: Line[]) => void;
}) {
  return (
    <div className="grid gap-2">
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and are edited in place
        <div key={`${index}-${line.productId}`} className="flex items-center gap-2">
          <NativeSelect
            aria-label={t.dash.sales.pickProduct}
            value={line.productId}
            onChange={(e) =>
              onChange(lines.map((l, i) => (i === index ? { ...l, productId: e.target.value } : l)))
            }
          >
            <option value="">{t.dash.sales.pickProduct}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.range}: {p.name}
              </option>
            ))}
          </NativeSelect>
          <Input
            aria-label={t.dash.sales.qty}
            type="number"
            min={1}
            max={999}
            value={line.qty}
            onChange={(e) =>
              onChange(
                lines.map((l, i) =>
                  i === index ? { ...l, qty: Math.max(1, Number(e.target.value) || 1) } : l,
                ),
              )
            }
            className="w-24"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t.dash.sales.removeLine}
            onClick={() => onChange(lines.filter((_, i) => i !== index))}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...lines, { productId: '', qty: 1 }])}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t.dash.sales.addLine}
      </Button>
    </div>
  );
}

const validLines = (lines: Line[]) => lines.filter((l) => l.productId && l.qty > 0);

type ActionState =
  | { kind: 'void'; sale: SaleDto }
  | { kind: 'correct'; sale: SaleDto }
  | { kind: 'add'; shift: ShiftListItemDto }
  | { kind: 'counts'; shift: ShiftListItemDto }
  | { kind: 'reopen'; shift: ShiftListItemDto }
  | { kind: 'closeForBa'; shift: ShiftListItemDto };

function ActionDialog({
  action,
  products,
  onClose,
  onDone,
}: {
  action: ActionState;
  products: ProductDto[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<Line[]>(
    action.kind === 'correct'
      ? action.sale.items.map((i) => ({ productId: i.productId, qty: i.qty }))
      : [{ productId: '', qty: 1 }],
  );
  const [kind, setKind] = useState<'BUKA' | 'TUTUP'>('BUKA');
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const detail = useAsync(
    () =>
      action.kind === 'counts'
        ? api<ShiftDetailDto>('GET', `/shifts/${action.shift.id}`)
        : Promise.resolve(null),
    [action.kind === 'counts' ? action.shift.id : ''],
  );
  const current = (() => {
    if (detail.status !== 'ready' || !detail.data) return {};
    const source = kind === 'BUKA' ? detail.data.opening : detail.data.closing;
    return Object.fromEntries(source.map((c) => [c.productId, c.qty]));
  })();
  const values: Record<string, number> = counts ?? current;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (action.kind === 'void')
        await api('POST', `/sales/${action.sale.id}/void`, { body: { reason } });
      if (action.kind === 'correct')
        await api('POST', `/sales/${action.sale.id}/correct`, {
          body: { items: validLines(lines), reason },
        });
      if (action.kind === 'add')
        await api('POST', '/sales/manual', {
          body: { shiftId: action.shift.id, items: validLines(lines), reason },
        });
      if (action.kind === 'reopen')
        await api('POST', `/shifts/${action.shift.id}/reopen`, { body: { reason } });
      if (action.kind === 'closeForBa')
        await api('POST', `/shifts/${action.shift.id}/close`, { body: { reason } });
      if (action.kind === 'counts') {
        await api('PUT', `/shifts/${action.shift.id}/counts`, {
          body: {
            kind,
            reason,
            counts: products.map((p) => ({ productId: p.id, qty: values[p.id] ?? 0 })),
          },
        });
      }
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const needsLines = action.kind === 'correct' || action.kind === 'add';
  const title = {
    void: t.dash.sales.voidTitle,
    correct: t.dash.sales.correctTitle,
    add: t.dash.sales.addTitle,
    counts: t.dash.shifts.editCounts,
    reopen: t.dash.shifts.reopenTitle,
    closeForBa: t.dash.shifts.closeForBaTitle,
  }[action.kind];
  const hint = {
    void: t.dash.sales.voidHint,
    correct: t.dash.sales.correctHint,
    add: t.dash.sales.addHint,
    counts: t.common.reasonHint,
    reopen: t.dash.shifts.reopenHint,
    closeForBa: t.dash.shifts.closeForBaHint,
  }[action.kind];
  const disabled =
    busy || reason.trim().length < 3 || (needsLines && validLines(lines).length === 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{hint}</DialogDescription>
        </DialogHeader>
        {needsLines ? <LinesEditor products={products} lines={lines} onChange={setLines} /> : null}
        {action.kind === 'counts' ? (
          <div className="grid gap-3">
            <NativeSelect
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as 'BUKA' | 'TUTUP');
                setCounts(null);
              }}
              aria-label={t.dash.shifts.title}
            >
              <option value="BUKA">{t.dash.shifts.opening}</option>
              <option value="TUTUP" disabled={action.shift.status !== 'CLOSED'}>
                {t.dash.shifts.closing}
              </option>
            </NativeSelect>
            {detail.status === 'loading' ? <Skeleton className="h-24 w-full" /> : null}
            {detail.status === 'ready' ? (
              <ul className="grid max-h-72 gap-1.5 overflow-y-auto pr-1">
                {products.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{p.name}</span>
                    <Input
                      aria-label={p.name}
                      type="number"
                      min={0}
                      value={values[p.id] ?? 0}
                      onChange={(e) =>
                        setCounts({ ...values, [p.id]: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-24"
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <label className="grid gap-1.5 text-sm font-medium">
          {t.common.reason}
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </label>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            variant={action.kind === 'void' ? 'destructive' : 'default'}
            disabled={disabled}
            onClick={submit}
          >
            {action.kind === 'void'
              ? t.dash.sales.saveVoid
              : action.kind === 'add'
                ? t.dash.sales.saveAdd
                : t.dash.sales.saveCorrect}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SalesScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const { filters, update } = useFilters(today, 'today');
  const query = filterQuery(filters);
  const key = JSON.stringify(query);
  const [showVoided, setShowVoided] = useState(true);
  const [extra, setExtra] = useState<SaleDto[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [action, setAction] = useState<ActionState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const first = useAsync(() => {
    setExtra([]);
    return api<{ items: SaleDto[]; nextCursor: string | null }>('GET', '/sales', {
      query: { ...query, limit: 50, voided: showVoided ? 'include' : 'exclude' },
    });
  }, [key, showVoided]);
  const shifts = useAsync(
    () => api<{ items: ShiftListItemDto[] }>('GET', '/shifts', { query: { ...query, limit: 200 } }),
    [key],
  );
  const products = useAsync(
    () => api<{ items: ProductDto[] }>('GET', '/products', { query: { limit: 100 } }),
    [],
  );
  const [cursor, setCursor] = useState<string | null>(null);

  const rows = first.status === 'ready' ? [...first.data.items, ...extra] : [];
  const next =
    cursor ?? (first.status === 'ready' && extra.length === 0 ? first.data.nextCursor : null);

  async function loadMore() {
    const token = cursor ?? (first.status === 'ready' ? first.data.nextCursor : null);
    if (!token) return;
    setLoadingMore(true);
    try {
      const page = await api<{ items: SaleDto[]; nextCursor: string | null }>('GET', '/sales', {
        query: { ...query, limit: 50, cursor: token, voided: showVoided ? 'include' : 'exclude' },
      });
      setExtra((e) => [...e, ...page.items]);
      setCursor(page.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  function done() {
    setAction(null);
    setNotice(t.dash.sales.done);
    setCursor(null);
    first.reload();
    shifts.reload();
  }

  return (
    <div className="grid gap-6">
      <PageHeader title={t.dash.sales.title} description={t.dash.sales.hint} />
      <FilterBar filters={filters} onChange={update} defaultPreset="today" />
      {notice ? (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}

      <Tabs defaultValue="sales">
        <TabsList>
          <TabsTrigger value="sales">{t.dash.sales.title}</TabsTrigger>
          <TabsTrigger value="shifts">{t.dash.shifts.title}</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="grid gap-3 pt-4">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showVoided}
              onChange={(e) => setShowVoided(e.target.checked)}
            />
            {t.dash.sales.showVoided}
          </label>
          <Panel
            title={t.dash.sales.title}
            status={first.status}
            onRetry={first.reload}
            errorTitle={t.dash.sales.loadFailed}
          >
            {first.status === 'ready' ? (
              <div className="grid gap-3">
                <SortableTable<SaleDto>
                  caption={t.dash.sales.title}
                  rows={rows}
                  rowKey={(s) => s.id}
                  initialSort={{ key: 'time', direction: 'desc' }}
                  empty={<EmptyLine title={t.dash.sales.empty} hint={t.dash.sales.emptyHint} />}
                  rowClassName={(s) => (s.voidedAt ? 'text-muted-foreground' : undefined)}
                  columns={[
                    {
                      key: 'time',
                      header: t.dash.sales.time,
                      sortValue: (s) => s.serverTime,
                      cell: (s) => (
                        <span className="num grid w-max whitespace-nowrap">
                          <span>
                            {formatBusinessDate(s.businessDate, 'short')}{' '}
                            {formatTime(new Date(s.serverTime))}
                          </span>
                          {s.clientTime ? (
                            <span className="text-xs text-muted-foreground">
                              {t.dash.traffic.captured} {formatTime(new Date(s.clientTime))}
                            </span>
                          ) : null}
                        </span>
                      ),
                    },
                    {
                      key: 'ba',
                      header: t.dash.sales.ba,
                      sortValue: (s) => s.baName,
                      cell: (s) => s.baName,
                    },
                    {
                      key: 'outlet',
                      header: t.dash.sales.outlet,
                      sortValue: (s) => s.outletName,
                      cell: (s) => s.outletName,
                    },
                    {
                      key: 'customer',
                      header: t.dash.customer.column,
                      sortValue: (s) => s.customer.name ?? '',
                      cell: (s) =>
                        s.customer.status === 'RECORDED' ? (
                          <span className="grid">
                            <span className="font-medium">
                              {s.customer.name ?? t.dash.customer.recorded}
                            </span>
                            {s.customer.phone ? (
                              <span className="num text-xs text-muted-foreground">
                                {s.customer.phone}
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            {s.customer.status === 'DECLINED'
                              ? t.dash.customer.declined
                              : t.dash.customer.none}
                          </span>
                        ),
                    },
                    {
                      key: 'items',
                      header: t.dash.sales.items,
                      cell: (s) => (
                        <ul className="grid gap-0.5">
                          {s.items.map((i) => (
                            <li
                              key={i.productId}
                              className={s.voidedAt ? 'line-through' : undefined}
                            >
                              {i.qty} x {i.productName}
                            </li>
                          ))}
                          {s.voidedAt ? (
                            <li className="text-xs text-muted-foreground">
                              {fill(t.dash.sales.voidReason, { reason: s.voidReason ?? '' })}
                            </li>
                          ) : null}
                        </ul>
                      ),
                    },
                    {
                      key: 'units',
                      header: t.dash.sales.units,
                      align: 'right',
                      sortValue: (s) => s.units,
                      cell: (s) => formatNumber(s.units),
                    },
                    {
                      key: 'status',
                      header: t.dash.sales.status,
                      cell: (s) => (
                        <span className="flex flex-wrap gap-1">
                          <Badge variant={s.voidedAt ? 'outline' : 'secondary'}>
                            {s.voidedAt ? t.dash.sales.voided : t.dash.sales.active}
                          </Badge>
                          {s.correctedFrom ? (
                            <Badge variant="outline">{t.dash.sales.corrected}</Badge>
                          ) : null}
                        </span>
                      ),
                    },
                    ...(isManager
                      ? [
                          {
                            key: 'actions',
                            header: t.common.actions,
                            cell: (s: SaleDto) =>
                              s.voidedAt ? null : (
                                <span className="flex gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setAction({ kind: 'correct', sale: s })}
                                  >
                                    {t.dash.sales.correct}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setAction({ kind: 'void', sale: s })}
                                  >
                                    {t.dash.sales.void}
                                  </Button>
                                </span>
                              ),
                          },
                        ]
                      : []),
                  ]}
                />
                {next ? (
                  <Button variant="outline" disabled={loadingMore} onClick={loadMore}>
                    {t.common.loadMore}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </Panel>
        </TabsContent>

        <TabsContent value="shifts" className="pt-4">
          <Panel
            title={t.dash.shifts.title}
            status={shifts.status}
            onRetry={shifts.reload}
            errorTitle={t.dash.sales.loadFailed}
          >
            {shifts.status === 'ready' ? (
              <SortableTable<ShiftListItemDto>
                caption={t.dash.shifts.title}
                rows={shifts.data.items}
                rowKey={(s) => s.id}
                initialSort={{ key: 'date', direction: 'desc' }}
                empty={<EmptyLine title={t.dash.sales.empty} hint={t.dash.sales.emptyHint} />}
                columns={[
                  {
                    key: 'date',
                    header: t.dash.attention.date,
                    sortValue: (s) => s.businessDate,
                    cell: (s) => formatBusinessDate(s.businessDate, 'short'),
                  },
                  {
                    key: 'ba',
                    header: t.dash.sales.ba,
                    sortValue: (s) => s.baName,
                    cell: (s) => s.baName,
                  },
                  {
                    key: 'outlet',
                    header: t.dash.sales.outlet,
                    sortValue: (s) => s.outletName,
                    cell: (s) => `${s.outletName}, ${s.regionName}`,
                  },
                  {
                    key: 'workShift',
                    header: t.admin.workShift.label,
                    sortValue: (s) => s.workShift ?? '',
                    cell: (s) => (s.workShift ? t.admin.workShift[s.workShift] : '-'),
                  },
                  {
                    key: 'units',
                    header: t.dash.sales.units,
                    align: 'right',
                    sortValue: (s) => s.units,
                    cell: (s) => formatNumber(s.units),
                  },
                  {
                    key: 'tx',
                    header: t.dash.overview.transactions,
                    align: 'right',
                    sortValue: (s) => s.transactions,
                    cell: (s) => formatNumber(s.transactions),
                  },
                  {
                    key: 'status',
                    header: t.dash.sales.status,
                    cell: (s) => (
                      <Badge variant={s.status === 'OPEN' ? 'secondary' : 'outline'}>
                        {s.status === 'OPEN' ? t.dash.live.open : t.dash.live.closed}
                      </Badge>
                    ),
                  },
                  ...(isManager
                    ? [
                        {
                          key: 'actions',
                          header: t.common.actions,
                          cell: (s: ShiftListItemDto) => (
                            <span className="flex flex-wrap gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setAction({ kind: 'add', shift: s })}
                              >
                                {t.dash.sales.add}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setAction({ kind: 'counts', shift: s })}
                              >
                                {t.dash.shifts.editCounts}
                              </Button>
                              {s.status === 'CLOSED' ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setAction({ kind: 'reopen', shift: s })}
                                >
                                  {t.dash.shifts.reopen}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setAction({ kind: 'closeForBa', shift: s })}
                                >
                                  {t.dash.shifts.closeForBa}
                                </Button>
                              )}
                            </span>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            ) : null}
          </Panel>
        </TabsContent>
      </Tabs>

      {action ? (
        <ActionDialog
          action={action}
          products={products.status === 'ready' ? products.data.items : []}
          onClose={() => setAction(null)}
          onDone={done}
        />
      ) : null}
    </div>
  );
}
