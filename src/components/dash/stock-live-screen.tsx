'use client';

import { Radio } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Segmented } from '@/components/ui/segmented';
import { suggestTransfers } from '@/domain/stock-transfer';
import { api } from '@/lib/api-client';
import type { ProductDto, RegionDto } from '@/lib/api-schemas';
import type { MovementListDto } from '@/lib/api-schemas-ops';
import type {
  ProductStockDto,
  StockLineDto,
  StoreStockDetailDto,
  StoreStockDto,
  StoreStockListDto,
} from '@/lib/api-schemas-store';
import { formatDateTime, formatNumber, formatTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { MovementDialog, type MovementPreset } from './movement-dialog';
import { EmptyLine, Panel, StatCard } from './panels';
import { SortableTable } from './sortable-table';

const a = t.admin.stockLive;
const POLL_MS = 30_000;

/** Habis, Menipis or Aman: the word is always there, the colour only helps. */
export function StockBadge({ status }: { status: StockLineDto['status'] }) {
  const tone =
    status === 'OUT'
      ? 'bg-danger-soft text-danger'
      : status === 'LOW'
        ? 'bg-warning-soft text-warning'
        : 'bg-success-soft text-success';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap',
        tone,
      )}
    >
      {a.status[status]}
    </span>
  );
}

export function ClassChip({ code }: { code: string | null }) {
  if (!code) return <span className="text-muted-foreground">-</span>;
  return (
    <span className="inline-flex min-w-8 items-center justify-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-secondary-foreground">
      {code}
    </span>
  );
}

function ageText(iso: string | null): string {
  if (!iso) return a.notCounted;
  return formatDateTime(new Date(iso));
}

export function StockLiveScreen() {
  const [view, setView] = useState<'store' | 'product'>('store');
  const [regionId, setRegionId] = useState('');
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 300);
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [productId, setProductId] = useState('');
  const [record, setRecord] = useState<MovementPreset | null>(null);
  const [movementsKey, setMovementsKey] = useState(0);

  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const products = useAsync(
    () => api<{ items: ProductDto[] }>('GET', '/products', { query: { limit: 100 } }),
    [],
  );
  const list = useAsync(
    () =>
      api<StoreStockListDto>('GET', '/store-stock', {
        query: { ...(regionId && { regionId }), ...(q && { q }) },
      }),
    [regionId, q],
    { pollMs: POLL_MS },
  );

  const regionOptions = regions.status === 'ready' ? regions.data.items : [];
  const productOptions =
    products.status === 'ready' ? products.data.items.filter((p) => p.isActive) : [];

  const stores = list.status === 'ready' ? list.data.stores : [];
  const totals = useMemo(
    () => ({
      stores: stores.length,
      withOut: stores.filter((s) => s.outCount > 0).length,
      outSku: stores.reduce((sum, s) => sum + s.outCount, 0),
      lowSku: stores.reduce((sum, s) => sum + s.lowCount, 0),
    }),
    [stores],
  );

  const updated = list.status === 'ready' ? formatTime(new Date(list.data.generatedAt)) : null;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={a.title}
        description={a.subtitle}
        note={a.estimateNote}
        actions={
          <>
            <Button variant="outline" onClick={() => setRecord({})}>
              {t.admin.movement.open}
            </Button>
            <span className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 text-xs font-bold text-success">
              <Radio className="size-3.5" aria-hidden="true" />
              {a.live}
              {updated ? (
                <span className="font-medium text-muted-foreground">
                  {fill(a.updated, { time: updated })}
                </span>
              ) : null}
            </span>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <Segmented
          label={a.viewLabel}
          value={view}
          onChange={(next) => {
            setView(next);
            setOpenStore(null);
          }}
          variant="track"
          options={[
            { value: 'store', label: a.viewStore },
            { value: 'product', label: a.viewProduct },
          ]}
        />
        <label className="grid min-w-44 gap-1 text-xs font-medium text-muted-foreground">
          {a.region}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{a.allRegions}</option>
            {regionOptions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        {view === 'store' ? (
          <label className="grid min-w-52 gap-1 text-xs font-medium text-muted-foreground">
            {a.searchStore}
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={a.searchPlaceholder}
              maxLength={100}
              autoComplete="off"
              inputMode="search"
            />
          </label>
        ) : (
          <label className="grid min-w-60 gap-1 text-xs font-medium text-muted-foreground">
            {a.chooseProduct}
            <NativeSelect value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">{a.chooseProduct}</option>
              {productOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
      </div>

      {view === 'store' ? (
        <StoreView
          list={list}
          totals={totals}
          openStore={openStore}
          onOpen={setOpenStore}
          stores={stores}
        />
      ) : (
        <ProductView productId={productId} regionId={regionId} onRecord={setRecord} />
      )}

      <MovementsPanel reloadKey={movementsKey} />

      {record ? (
        <MovementDialog
          preset={record}
          onClose={() => setRecord(null)}
          onSaved={() => {
            setRecord(null);
            setMovementsKey((k) => k + 1);
            list.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function StoreView({
  list,
  totals,
  stores,
  openStore,
  onOpen,
}: {
  list: ReturnType<typeof useAsync<StoreStockListDto>>;
  totals: { stores: number; withOut: number; outSku: number; lowSku: number };
  stores: StoreStockDto[];
  openStore: string | null;
  onOpen: (id: string | null) => void;
}) {
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (openStore) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [openStore]);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={a.summary.stores} value={formatNumber(totals.stores)} />
        <StatCard label={a.summary.withOut} value={formatNumber(totals.withOut)} />
        <StatCard label={a.summary.outSku} value={formatNumber(totals.outSku)} />
        <StatCard label={a.summary.lowSku} value={formatNumber(totals.lowSku)} />
      </div>

      {openStore ? (
        <div ref={detailRef} className="scroll-mt-4">
          <StoreDetail outletId={openStore} onClose={() => onOpen(null)} />
        </div>
      ) : null}

      <Panel
        title={a.viewStore}
        status={list.status}
        onRetry={list.reload}
        errorTitle={a.loadFailed}
        skeleton="table"
      >
        <SortableTable<StoreStockDto>
          caption={a.title}
          rows={stores}
          rowKey={(r) => r.outletId}
          initialSort={{ key: 'out', direction: 'desc' }}
          empty={<EmptyLine title={a.emptyStores} hint={a.emptyHint} />}
          rowClassName={(r) => (r.outletId === openStore ? 'bg-secondary/50' : undefined)}
          columns={[
            {
              key: 'store',
              header: a.col.store,
              sortValue: (r) => r.outletName,
              cell: (r) => <span className="font-bold">{r.outletName}</span>,
            },
            {
              key: 'region',
              header: a.col.region,
              sortValue: (r) => r.regionName,
              cell: (r) => r.regionName,
            },
            {
              key: 'cls',
              header: a.col.cls,
              sortValue: (r) => r.classCode ?? '',
              cell: (r) => <ClassChip code={r.classCode} />,
            },
            {
              key: 'total',
              header: a.col.total,
              align: 'right',
              sortValue: (r) => r.totalQty,
              cell: (r) => <span className="num">{formatNumber(r.totalQty)}</span>,
            },
            {
              key: 'counted',
              header: a.col.counted,
              align: 'right',
              sortValue: (r) => r.skuCounted,
              cell: (r) => (
                <span className="num">
                  {r.skuCounted}/{r.skuTotal}
                </span>
              ),
            },
            {
              key: 'out',
              header: a.col.out,
              align: 'right',
              sortValue: (r) => r.outCount,
              cell: (r) => (
                <span className={cn('num', r.outCount > 0 && 'font-bold text-danger')}>
                  {r.outCount}
                </span>
              ),
            },
            {
              key: 'low',
              header: a.col.low,
              align: 'right',
              sortValue: (r) => r.lowCount,
              cell: (r) => (
                <span className={cn('num', r.lowCount > 0 && 'font-bold text-warning')}>
                  {r.lowCount}
                </span>
              ),
            },
            {
              key: 'sold',
              header: a.col.sold14,
              align: 'right',
              sortValue: (r) => r.soldLast14Days,
              cell: (r) => <span className="num">{formatNumber(r.soldLast14Days)}</span>,
            },
            {
              key: 'oldest',
              header: a.col.oldest,
              sortValue: (r) => r.oldestCountAt ?? '',
              cell: (r) => (
                <span className="num whitespace-nowrap">{ageText(r.oldestCountAt)}</span>
              ),
            },
            {
              key: 'detail',
              kind: 'actions',
              header: a.col.detail,
              cell: (r) => (
                <Button
                  size="sm"
                  variant={r.outletId === openStore ? 'secondary' : 'outline'}
                  onClick={() => onOpen(r.outletId === openStore ? null : r.outletId)}
                  aria-expanded={r.outletId === openStore}
                >
                  {a.showDetail}
                </Button>
              ),
            },
          ]}
        />
      </Panel>
    </>
  );
}

function StoreDetail({ outletId, onClose }: { outletId: string; onClose: () => void }) {
  const detail = useAsync(
    () => api<StoreStockDetailDto>('GET', `/store-stock/${outletId}`),
    [outletId],
    { pollMs: POLL_MS },
  );
  const title =
    detail.status === 'ready'
      ? fill(a.detailTitle, { store: detail.data.store.outletName })
      : a.detailTitle.replace('{store}', '');
  const missing =
    detail.status === 'ready' ? detail.data.store.skuTotal - detail.data.store.skuCounted : 0;
  return (
    <Panel
      title={title}
      status={detail.status}
      onRetry={detail.reload}
      errorTitle={a.loadFailed}
      skeleton="table"
      action={
        <Button size="sm" variant="ghost" onClick={onClose}>
          {a.closeDetail}
        </Button>
      }
    >
      {detail.status === 'ready' ? (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{a.detailHint}</p>
          {missing > 0 ? (
            <p className="text-sm text-warning">
              {fill(a.neverCounted, { n: missing, total: detail.data.store.skuTotal })}
            </p>
          ) : null}
          <SortableTable<StockLineDto>
            caption={title}
            rows={detail.data.lines}
            rowKey={(r) => r.productId}
            initialSort={{ key: 'qty', direction: 'asc' }}
            empty={<EmptyLine title={a.emptyProduct} />}
            columns={[
              {
                key: 'product',
                header: a.col.product,
                sortValue: (r) => r.productName,
                cell: (r) => <span className="font-medium">{r.productName}</span>,
              },
              {
                key: 'range',
                header: a.col.range,
                sortValue: (r) => r.range,
                cell: (r) => r.range,
              },
              {
                key: 'qty',
                header: a.col.qty,
                align: 'right',
                sortValue: (r) => r.qty,
                cell: (r) => <span className="num font-bold">{formatNumber(r.qty)}</span>,
              },
              {
                key: 'counted',
                header: a.col.countedQty,
                align: 'right',
                sortValue: (r) => r.countedQty,
                cell: (r) => <span className="num">{formatNumber(r.countedQty)}</span>,
              },
              {
                key: 'sold',
                header: a.col.soldSince,
                align: 'right',
                sortValue: (r) => r.soldSince,
                cell: (r) => <span className="num">{formatNumber(r.soldSince)}</span>,
              },
              {
                key: 'moved',
                header: t.admin.movement.moved,
                align: 'right',
                sortValue: (r) => r.movedSince,
                cell: (r) => (
                  <span className="num">
                    {r.movedSince > 0 ? '+' : ''}
                    {formatNumber(r.movedSince)}
                  </span>
                ),
              },
              {
                key: 'at',
                header: a.col.countedAt,
                sortValue: (r) => r.countedAt,
                cell: (r) => (
                  <span className="num whitespace-nowrap">
                    {formatDateTime(new Date(r.countedAt))}
                  </span>
                ),
              },
              {
                key: 'source',
                header: a.col.source,
                sortValue: (r) => r.source,
                cell: (r) => a.source[r.source] ?? r.source,
              },
              {
                key: 'status',
                header: a.col.status,
                sortValue: (r) => r.qty,
                cell: (r) => <StockBadge status={r.status} />,
              },
            ]}
          />
        </div>
      ) : null}
    </Panel>
  );
}

function MovementsPanel({ reloadKey }: { reloadKey: number }) {
  const m = t.admin.movement;
  const data = useAsync(
    () => api<MovementListDto>('GET', '/stock-movements', { query: { limit: 20 } }),
    [reloadKey],
  );
  return (
    <Panel title={m.historyTitle} status={data.status} onRetry={data.reload} skeleton="table">
      {data.status === 'ready' ? (
        <SortableTable<MovementListDto['items'][number]>
          caption={m.historyTitle}
          rows={data.data.items}
          rowKey={(r) => r.id}
          empty={<EmptyLine title={m.historyEmpty} />}
          columns={[
            {
              key: 'time',
              header: m.col.time,
              sortValue: (r) => r.occurredAt,
              cell: (r) => (
                <span className="num whitespace-nowrap">
                  {formatDateTime(new Date(r.occurredAt))}
                </span>
              ),
            },
            { key: 'kind', header: m.col.kind, cell: (r) => m.historyKind[r.kind] ?? r.kind },
            { key: 'from', header: m.col.from, cell: (r) => r.fromOutletName ?? '-' },
            { key: 'to', header: m.col.to, cell: (r) => r.toOutletName },
            { key: 'product', header: m.col.product, cell: (r) => r.productName },
            {
              key: 'qty',
              header: m.col.qty,
              align: 'right',
              sortValue: (r) => r.qty,
              cell: (r) => <span className="num font-bold">{formatNumber(r.qty)}</span>,
            },
            { key: 'by', header: m.col.by, cell: (r) => r.recordedByName },
          ]}
        />
      ) : null}
    </Panel>
  );
}

function ProductView({
  productId,
  regionId,
  onRecord,
}: {
  productId: string;
  regionId: string;
  onRecord: (preset: MovementPreset) => void;
}) {
  const data = useAsync(
    () =>
      productId
        ? api<ProductStockDto>('GET', `/store-stock/products/${productId}`, {
            query: { ...(regionId && { regionId }) },
          })
        : Promise.resolve<ProductStockDto | null>(null),
    [productId, regionId],
    { pollMs: POLL_MS },
  );

  if (!productId) {
    return <EmptyLine title={a.chooseProduct} hint={a.productHint} />;
  }
  const ready = data.status === 'ready' ? data.data : null;
  const hints = ready
    ? suggestTransfers(
        ready.stores.map((s) => ({
          outletId: s.outletId,
          outletName: s.outletName,
          qty: s.qty,
          sold14: s.productSold14Days,
        })),
        ready.lowLevel,
      )
    : [];

  return (
    <>
      <Panel
        title={a.transfers.title}
        status={data.status}
        onRetry={data.reload}
        errorTitle={a.loadFailed}
        skeleton="list"
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{a.transfers.hint}</p>
          {hints.length === 0 ? (
            <EmptyLine title={a.transfers.none} hint={a.transfers.noneHint} />
          ) : (
            <ul className="grid gap-2">
              {hints.map((h) => (
                <li
                  key={`${h.fromOutletId}:${h.toOutletId}`}
                  className="rounded-xl bg-secondary/60 px-4 py-3 text-sm"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="num font-bold">
                      {fill(a.transfers.line, {
                        qty: h.qty,
                        from: h.fromOutletName,
                        to: h.toOutletName,
                      })}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onRecord({
                          kind: 'TRANSFER',
                          fromOutletId: h.fromOutletId,
                          toOutletId: h.toOutletId,
                          productId,
                          qty: h.qty,
                        })
                      }
                    >
                      {t.admin.movement.record}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{a.transfers.rule}</p>
        </div>
      </Panel>

      <Panel
        title={ready ? ready.productName : a.viewProduct}
        status={data.status}
        onRetry={data.reload}
        errorTitle={a.loadFailed}
        skeleton="table"
      >
        {ready ? (
          <SortableTable<ProductStockDto['stores'][number]>
            caption={ready.productName}
            rows={ready.stores}
            rowKey={(r) => r.outletId}
            initialSort={{ key: 'qty', direction: 'asc' }}
            empty={<EmptyLine title={a.emptyProduct} />}
            columns={[
              {
                key: 'store',
                header: a.col.store,
                sortValue: (r) => r.outletName,
                cell: (r) => <span className="font-bold">{r.outletName}</span>,
              },
              {
                key: 'region',
                header: a.col.region,
                sortValue: (r) => r.regionName,
                cell: (r) => r.regionName,
              },
              {
                key: 'qty',
                header: a.col.qty,
                align: 'right',
                sortValue: (r) => r.qty,
                cell: (r) => <span className="num font-bold">{formatNumber(r.qty)}</span>,
              },
              {
                key: 'status',
                header: a.col.status,
                sortValue: (r) => r.qty,
                cell: (r) => <StockBadge status={r.status} />,
              },
              {
                key: 'sold14',
                header: a.col.productSold14,
                align: 'right',
                sortValue: (r) => r.productSold14Days,
                cell: (r) => <span className="num">{formatNumber(r.productSold14Days)}</span>,
              },
              {
                key: 'storeSold',
                header: a.col.sold14,
                align: 'right',
                sortValue: (r) => r.soldLast14Days,
                cell: (r) => <span className="num">{formatNumber(r.soldLast14Days)}</span>,
              },
              {
                key: 'at',
                header: a.col.countedAt,
                sortValue: (r) => r.countedAt,
                cell: (r) => (
                  <span className="num whitespace-nowrap">
                    {formatDateTime(new Date(r.countedAt))}
                  </span>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
    </>
  );
}
