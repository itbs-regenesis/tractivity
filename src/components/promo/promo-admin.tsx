'use client';

import { Copy, Pause, Pencil, Play, Plus, X } from 'lucide-react';
import { cloneElement, useId, useMemo, useState } from 'react';
import { ListShell } from '@/components/master/parts';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { businessDateOf, firstDayOf, yearMonthOf } from '@/domain/dates';
import { PROMOTION_TYPES, STACKING_MODES } from '@/domain/enums';
import { api, apiAll } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto } from '@/lib/api-schemas';
import type { PromotionAdminDto, SimulateResultDto } from '@/lib/api-schemas-admin';
import type { PromoPerformanceDto } from '@/lib/api-schemas-analytics';
import { formatNumber, formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';

type Params = Record<string, unknown>;
type Draft = {
  name: string;
  description: string;
  type: (typeof PROMOTION_TYPES)[number];
  status: 'draft' | 'active' | 'paused' | 'expired';
  params: Params;
  startsAt: string;
  endsAt: string;
  daysOfWeek: number[];
  allOutlets: boolean;
  outletIds: string[];
  eligibleProductIds: string[];
  priority: string;
  stackingMode: (typeof STACKING_MODES)[number];
  maxTotalUses: string;
};

/** A datetime-local value is written and read as Asia/Jakarta time (UTC+7, no daylight saving). */
const toLocal = (iso: string) =>
  new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (local: string) => new Date(`${local}:00+07:00`).toISOString();

function blank(): Draft {
  const now = new Date();
  return {
    name: '',
    description: '',
    type: 'PERCENT_OFF',
    status: 'draft',
    params: { percent: '10' },
    startsAt: toLocal(now.toISOString()),
    endsAt: toLocal(new Date(now.getTime() + 30 * 86_400_000).toISOString()),
    daysOfWeek: [],
    allOutlets: true,
    outletIds: [],
    eligibleProductIds: [],
    priority: '100',
    stackingMode: 'EXCLUSIVE',
    maxTotalUses: '',
  };
}

function draftOf(p: PromotionAdminDto, copy = false): Draft {
  return {
    name: copy ? `${p.name} (salinan)` : p.name,
    description: p.description ?? '',
    type: p.type,
    status: copy ? 'draft' : p.status,
    params: p.params,
    startsAt: toLocal(p.startsAt),
    endsAt: toLocal(p.endsAt),
    daysOfWeek: p.daysOfWeek ?? [],
    allOutlets: p.allOutlets,
    outletIds: p.outletIds,
    eligibleProductIds: p.eligibleProductIds,
    priority: String(p.priority),
    stackingMode: p.stackingMode,
    maxTotalUses: p.maxTotalUses === null ? '' : String(p.maxTotalUses),
  };
}

/** The request body for a draft; also what the simulator uses to try a promotion before saving. */
function bodyOf(d: Draft) {
  return {
    name: d.name.trim() || 'Rancangan',
    description: d.description.trim() || null,
    type: d.type,
    status: d.status,
    params: d.params,
    startsAt: fromLocal(d.startsAt),
    endsAt: fromLocal(d.endsAt),
    daysOfWeek: d.daysOfWeek.length > 0 ? d.daysOfWeek : null,
    allOutlets: d.allOutlets,
    outletIds: d.allOutlets ? [] : d.outletIds,
    eligibleProductIds: d.eligibleProductIds,
    priority: Number(d.priority || 100),
    stackingMode: d.stackingMode,
    maxTotalUses: d.maxTotalUses === '' ? null : Number(d.maxTotalUses),
  };
}

const digits = (value: string) => value.replace(/\D/g, '').slice(0, 11);

export function PromoAdmin() {
  const list = useAsync(() => api<{ items: PromotionAdminDto[] }>('GET', '/promotions'), []);
  const performance = useAsync(() => {
    const today = businessDateOf(new Date());
    return api<PromoPerformanceDto>('GET', '/analytics/promotions', {
      query: { from: firstDayOf(yearMonthOf(new Date())), to: today },
    });
  }, []);
  const products = useAsync(() => apiAll<ProductDto>('/products'), []);
  const outlets = useAsync(() => apiAll<OutletDto>('/outlets'), []);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const perfOf = useMemo(
    () => new Map((performance.data?.rows ?? []).map((r) => [r.promotionId, r])),
    [performance.data],
  );

  async function setStatus(p: PromotionAdminDto, status: 'active' | 'paused') {
    setError(null);
    try {
      await api('PATCH', `/promotions/${p.id}`, { body: { status } });
      setNotice(status === 'active' ? t.promoAdmin.activated : t.promoAdmin.paused);
      list.reload();
    } catch (e) {
      setError(describeError(e));
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.promoAdmin.title}</h1>
        <Button type="button" onClick={() => setEditing({ id: null, draft: blank() })}>
          <Plus aria-hidden="true" />
          {t.promoAdmin.add}
        </Button>
      </div>
      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">{t.promoAdmin.tabList}</TabsTrigger>
          <TabsTrigger value="simulator">{t.promoAdmin.tabSimulator}</TabsTrigger>
        </TabsList>
        <TabsContent value="list">
          {notice && (
            <p
              role="status"
              className="mb-3 rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success"
            >
              {notice}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
            >
              {error}
            </p>
          )}
          <ListShell
            status={list.status}
            onRetry={list.reload}
            isEmpty={list.status === 'ready' && (list.data?.items.length ?? 0) === 0}
            searching={false}
          >
            <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {list.data?.items.map((p) => {
                const perf = perfOf.get(p.id);
                return (
                  <li key={p.id} className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{p.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {t.promoAdmin.types[p.type]} · {t.promoAdmin.stacking[p.stackingMode]} ·{' '}
                          {t.promoAdmin.priorityShort} {formatNumber(p.priority)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
                          p.status === 'active' && 'bg-success-soft text-success',
                          p.status === 'paused' && 'bg-warning-soft text-warning',
                          (p.status === 'draft' || p.status === 'expired') &&
                            'bg-muted text-muted-foreground',
                        )}
                      >
                        {t.promoAdmin.status[p.status]}
                      </span>
                    </div>
                    {p.description && <p className="text-sm">{p.description}</p>}
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {p.startsAt.slice(0, 10)} - {p.endsAt.slice(0, 10)} ·{' '}
                      {p.allOutlets
                        ? t.promoAdmin.allOutlets
                        : `${p.outletIds.length} ${t.promoAdmin.outlets}`}
                      {p.maxTotalUses !== null &&
                        ` · ${formatNumber(p.usesCount)}/${formatNumber(p.maxTotalUses)}`}
                    </p>
                    <p className="text-sm tabular-nums">
                      {t.promoAdmin.performance}: {formatNumber(perf?.uses ?? 0)}{' '}
                      {t.promoAdmin.uses}, {formatRupiah(perf?.discountGiven ?? 0)}{' '}
                      {t.promoAdmin.discountGiven}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ id: p.id, draft: draftOf(p) })}
                      >
                        <Pencil aria-hidden="true" />
                        {t.promoAdmin.edit}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ id: null, draft: draftOf(p, true) })}
                      >
                        <Copy aria-hidden="true" />
                        {t.promoAdmin.duplicate}
                      </Button>
                      {p.status === 'active' ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setStatus(p, 'paused')}
                        >
                          <Pause aria-hidden="true" />
                          {t.promoAdmin.pause}
                        </Button>
                      ) : (
                        p.status !== 'expired' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setStatus(p, 'active')}
                          >
                            <Play aria-hidden="true" />
                            {t.promoAdmin.activate}
                          </Button>
                        )
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </ListShell>
        </TabsContent>
        <TabsContent value="simulator">
          <Simulator outlets={outlets.data ?? []} products={products.data ?? []} draft={null} />
        </TabsContent>
      </Tabs>

      {editing && (
        <Editor
          key={editing.id ?? 'new'}
          id={editing.id}
          initial={editing.draft}
          products={products.data ?? []}
          outlets={outlets.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={(warnings) => {
            setEditing(null);
            setNotice(
              warnings.length > 0
                ? `${t.promoAdmin.saved} ${t.promoAdmin.warning}: ${warnings.join(', ')}`
                : t.promoAdmin.saved,
            );
            list.reload();
            performance.reload();
          }}
        />
      )}
    </div>
  );
}

function Editor({
  id,
  initial,
  products,
  outlets,
  onClose,
  onSaved,
}: {
  id: string | null;
  initial: Draft;
  products: ProductDto[];
  outlets: OutletDto[];
  onClose: () => void;
  onSaved: (warnings: string[]) => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setD((current) => ({ ...current, ...patch }));
  const setParams = (patch: Params) =>
    setD((current) => ({ ...current, params: { ...current.params, ...patch } }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ warnings: Array<{ name: string }> }>(
        id ? 'PUT' : 'POST',
        id ? `/promotions/${id}` : '/promotions',
        {
          body: bodyOf(d),
        },
      );
      onSaved(result.warnings.map((w) => w.name));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{id ? t.promoAdmin.editTitle : t.promoAdmin.addTitle}</DialogTitle>
          <DialogDescription>{t.promoAdmin.builderHint}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.promoAdmin.fields.name}>
              <Input
                value={d.name}
                onChange={(e) => set({ name: e.target.value })}
                maxLength={100}
              />
            </Field>
            <Field label={t.promoAdmin.fields.type}>
              <NativeSelect
                value={d.type}
                onChange={(e) => {
                  const type = e.target.value as Draft['type'];
                  set({ type, params: defaultParams(type, products) });
                }}
              >
                {PROMOTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t.promoAdmin.types[type]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label={t.promoAdmin.fields.description}>
            <Input
              value={d.description}
              onChange={(e) => set({ description: e.target.value })}
              maxLength={300}
            />
          </Field>

          <fieldset className="grid grid-cols-1 gap-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">{t.promoAdmin.fields.rules}</legend>
            <ParamsEditor
              type={d.type}
              params={d.params}
              onChange={setParams}
              products={products}
            />
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.promoAdmin.fields.startsAt}>
              <Input
                type="datetime-local"
                value={d.startsAt}
                onChange={(e) => set({ startsAt: e.target.value })}
              />
            </Field>
            <Field label={t.promoAdmin.fields.endsAt}>
              <Input
                type="datetime-local"
                value={d.endsAt}
                onChange={(e) => set({ endsAt: e.target.value })}
              />
            </Field>
          </div>

          <fieldset className="flex flex-wrap gap-2 border-0 p-0">
            <legend className="mb-1 text-sm font-medium">{t.promoAdmin.fields.days}</legend>
            {t.analytics.weekdays.map((name, index) => {
              const day = index + 1;
              const on = d.daysOfWeek.includes(day);
              return (
                <Button
                  key={name}
                  type="button"
                  size="sm"
                  variant={on ? 'default' : 'outline'}
                  aria-pressed={on}
                  onClick={() =>
                    set({
                      daysOfWeek: on
                        ? d.daysOfWeek.filter((x) => x !== day)
                        : [...d.daysOfWeek, day].sort(),
                    })
                  }
                >
                  {name}
                </Button>
              );
            })}
            <span className="self-center text-xs text-muted-foreground">
              {t.promoAdmin.fields.daysHint}
            </span>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.promoAdmin.fields.priority}>
              <Input
                inputMode="numeric"
                value={d.priority}
                onChange={(e) => set({ priority: digits(e.target.value) })}
              />
            </Field>
            <Field label={t.promoAdmin.fields.stacking}>
              <NativeSelect
                value={d.stackingMode}
                onChange={(e) => set({ stackingMode: e.target.value as Draft['stackingMode'] })}
              >
                {STACKING_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t.promoAdmin.stacking[mode]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t.promoAdmin.fields.maxUses}>
              <Input
                inputMode="numeric"
                value={d.maxTotalUses}
                onChange={(e) => set({ maxTotalUses: digits(e.target.value) })}
                placeholder={t.promoAdmin.fields.noLimit}
              />
            </Field>
            <Field label={t.promoAdmin.fields.status}>
              <NativeSelect
                value={d.status}
                onChange={(e) => set({ status: e.target.value as Draft['status'] })}
              >
                {(['draft', 'active', 'paused', 'expired'] as const).map((status) => (
                  <option key={status} value={status}>
                    {t.promoAdmin.status[status]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          <fieldset className="grid grid-cols-1 gap-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">{t.promoAdmin.fields.outlets}</legend>
            <label className="flex min-h-12 items-center gap-2">
              <input
                type="checkbox"
                checked={d.allOutlets}
                onChange={(e) => set({ allOutlets: e.target.checked })}
                className="size-5"
              />
              {t.promoAdmin.allOutlets}
            </label>
            {!d.allOutlets && (
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {outlets.map((o) => (
                  <label key={o.id} className="flex min-h-10 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={d.outletIds.includes(o.id)}
                      onChange={(e) =>
                        set({
                          outletIds: e.target.checked
                            ? [...d.outletIds, o.id]
                            : d.outletIds.filter((x) => x !== o.id),
                        })
                      }
                    />
                    {o.name}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <Field label={t.promoAdmin.fields.skus}>
            <ProductPicker
              products={products}
              selected={d.eligibleProductIds}
              onChange={(ids) => set({ eligibleProductIds: ids })}
              emptyHint={t.promoAdmin.fields.allSkus}
            />
          </Field>

          <details className="rounded-lg border p-3">
            <summary className="min-h-10 cursor-pointer font-medium">
              {t.promoAdmin.tryDraft}
            </summary>
            <div className="pt-3">
              <Simulator outlets={outlets} products={products} draft={d} />
            </div>
          </details>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
            >
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" disabled={busy || d.name.trim().length < 2} onClick={save}>
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A label tied to its control, so screen readers (and tests) find the field by its name. */
function Field({ label, children }: { label: string; children: React.ReactElement }) {
  const id = useId();
  const labelled = children.type === Input || children.type === NativeSelect;
  return (
    <div className="grid gap-1">
      <Label htmlFor={labelled ? id : undefined}>{label}</Label>
      {labelled ? cloneElement(children as React.ReactElement<{ id?: string }>, { id }) : children}
    </div>
  );
}

function defaultParams(type: Draft['type'], products: ProductDto[]): Params {
  const first = products[0]?.id ?? '';
  const second = products[1]?.id ?? first;
  switch (type) {
    case 'PERCENT_OFF':
      return { percent: '10' };
    case 'AMOUNT_OFF_PER_UNIT':
      return { amount: 10_000 };
    case 'FIXED_UNIT_PRICE':
      return { unitPrice: 100_000 };
    case 'TIERED_QTY':
      return { tiers: [{ minQty: 2, percent: '5' }] };
    case 'BUY_X_GET_Y':
      return { buyQty: 2, getQty: 1, repeatable: false };
    case 'BUNDLE_PRICE':
      return {
        items: [
          { productId: first, qty: 1 },
          { productId: second, qty: 1 },
        ],
        bundlePrice: 100_000,
        repeatable: false,
      };
    case 'BASKET_PERCENT':
      return { percent: '5', minSubtotal: 500_000 };
    case 'BASKET_AMOUNT':
      return { amount: 25_000, minSubtotal: 300_000 };
    case 'GIFT_WITH_PURCHASE':
      return { giftProductId: first, giftQty: 1, minSubtotal: 500_000 };
  }
}

function ParamsEditor({
  type,
  params,
  onChange,
  products,
}: {
  type: Draft['type'];
  params: Params;
  onChange: (patch: Params) => void;
  products: ProductDto[];
}) {
  const f = t.promoAdmin.params;
  const text = (key: string) => String(params[key] ?? '');
  const num = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ [key]: e.target.value === '' ? undefined : Number(digits(e.target.value)) });
  const percent = (key: string) => (
    <Field label={f.percent}>
      <Input
        inputMode="decimal"
        value={text(key)}
        onChange={(e) => onChange({ [key]: e.target.value.replace(/[^\d.]/g, '').slice(0, 6) })}
      />
    </Field>
  );
  const money = (key: string, label: string) => (
    <Field label={label}>
      <Input inputMode="numeric" value={text(key)} onChange={num(key)} />
    </Field>
  );
  const productSelect = (key: string, label: string, optional = false) => (
    <Field label={label}>
      <NativeSelect value={text(key)} onChange={(e) => onChange({ [key]: e.target.value || null })}>
        {optional && <option value="">{t.promoAdmin.none}</option>}
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.skuCode} {p.name}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
  const repeat = (
    <>
      <label className="flex min-h-12 items-center gap-2">
        <input
          type="checkbox"
          className="size-5"
          checked={params.repeatable === true}
          onChange={(e) => onChange({ repeatable: e.target.checked })}
        />
        {f.repeatable}
      </label>
      {money('maxSets', f.maxSets)}
    </>
  );

  switch (type) {
    case 'PERCENT_OFF':
      return percent('percent');
    case 'AMOUNT_OFF_PER_UNIT':
      return money('amount', f.amount);
    case 'FIXED_UNIT_PRICE':
      return money('unitPrice', f.unitPrice);
    case 'BASKET_PERCENT':
      return (
        <>
          {percent('percent')}
          {money('minSubtotal', f.minSubtotal)}
          {money('maxDiscount', f.maxDiscount)}
        </>
      );
    case 'BASKET_AMOUNT':
      return (
        <>
          {money('amount', f.amount)}
          {money('minSubtotal', f.minSubtotal)}
        </>
      );
    case 'BUY_X_GET_Y':
      return (
        <>
          {money('buyQty', f.buyQty)}
          {money('getQty', f.getQty)}
          {productSelect('rewardProductId', f.reward, true)}
          {repeat}
        </>
      );
    case 'GIFT_WITH_PURCHASE':
      return (
        <>
          {productSelect('giftProductId', f.gift)}
          {money('giftQty', f.giftQty)}
          {money('minSubtotal', f.minSubtotal)}
          {productSelect('requiredProductId', f.required, true)}
        </>
      );
    case 'TIERED_QTY': {
      const tiers = (Array.isArray(params.tiers) ? params.tiers : []) as Array<
        Record<string, unknown>
      >;
      const update = (index: number, tier: Record<string, unknown>) =>
        onChange({ tiers: tiers.map((x, i) => (i === index ? tier : x)) });
      return (
        <div className="grid grid-cols-1 gap-2">
          {tiers.map((tier, index) => {
            const isPercent = 'percent' in tier;
            return (
              <div
                key={`tier-${String(tier.minQty)}-${String(tier.percent ?? tier.amountPerUnit)}`}
                className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2"
              >
                <Field label={f.minQty}>
                  <Input
                    inputMode="numeric"
                    value={String(tier.minQty ?? '')}
                    onChange={(e) =>
                      update(index, { ...tier, minQty: Number(digits(e.target.value)) })
                    }
                  />
                </Field>
                <Field label={f.tierKind}>
                  <NativeSelect
                    value={isPercent ? 'percent' : 'amount'}
                    onChange={(e) =>
                      update(
                        index,
                        e.target.value === 'percent'
                          ? { minQty: tier.minQty, percent: '5' }
                          : { minQty: tier.minQty, amountPerUnit: 5_000 },
                      )
                    }
                  >
                    <option value="percent">{f.percent}</option>
                    <option value="amount">{f.amountPerUnit}</option>
                  </NativeSelect>
                </Field>
                <Field label={isPercent ? f.percent : f.amountPerUnit}>
                  <Input
                    inputMode="decimal"
                    value={String(isPercent ? tier.percent : tier.amountPerUnit)}
                    onChange={(e) =>
                      update(
                        index,
                        isPercent
                          ? { ...tier, percent: e.target.value.replace(/[^\d.]/g, '') }
                          : { ...tier, amountPerUnit: Number(digits(e.target.value)) },
                      )
                    }
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={f.removeTier}
                  onClick={() => onChange({ tiers: tiers.filter((_, i) => i !== index) })}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() =>
              onChange({
                tiers: [
                  ...tiers,
                  { minQty: (Number(tiers[tiers.length - 1]?.minQty) || 1) + 1, percent: '5' },
                ],
              })
            }
          >
            <Plus aria-hidden="true" />
            {f.addTier}
          </Button>
        </div>
      );
    }
    case 'BUNDLE_PRICE': {
      const items = (Array.isArray(params.items) ? params.items : []) as Array<{
        productId: string;
        qty: number;
      }>;
      return (
        <div className="grid grid-cols-1 gap-2">
          {items.map((item, index) => (
            <div
              key={`item-${item.productId}-${item.qty}`}
              className="grid grid-cols-[1fr_6rem_auto] items-end gap-2"
            >
              <Field label={f.bundleItem}>
                <NativeSelect
                  value={item.productId}
                  onChange={(e) =>
                    onChange({
                      items: items.map((x, i) =>
                        i === index ? { ...x, productId: e.target.value } : x,
                      ),
                    })
                  }
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.skuCode} {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label={f.qty}>
                <Input
                  inputMode="numeric"
                  value={String(item.qty)}
                  onChange={(e) =>
                    onChange({
                      items: items.map((x, i) =>
                        i === index ? { ...x, qty: Number(digits(e.target.value)) || 1 } : x,
                      ),
                    })
                  }
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={f.removeItem}
                disabled={items.length <= 1}
                onClick={() => onChange({ items: items.filter((_, i) => i !== index) })}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() =>
              onChange({ items: [...items, { productId: products[0]?.id ?? '', qty: 1 }] })
            }
          >
            <Plus aria-hidden="true" />
            {f.addItem}
          </Button>
          {money('bundlePrice', f.bundlePrice)}
          {repeat}
        </div>
      );
    }
  }
}

function ProductPicker({
  products,
  selected,
  onChange,
  emptyHint,
}: {
  products: ProductDto[];
  selected: string[];
  onChange: (ids: string[]) => void;
  emptyHint: string;
}) {
  const [query, setQuery] = useState('');
  const matches = query.trim()
    ? products
        .filter(
          (p) =>
            !selected.includes(p.id) &&
            (p.name.toLowerCase().includes(query.toLowerCase()) ||
              p.skuCode.toLowerCase().includes(query.toLowerCase())),
        )
        .slice(0, 5)
    : [];
  return (
    <div className="grid grid-cols-1 gap-2">
      <Input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t.stock.search}
        aria-label={t.promoAdmin.fields.skus}
      />
      {matches.map((p) => (
        <Button
          key={p.id}
          type="button"
          variant="outline"
          className="justify-start"
          onClick={() => {
            onChange([...selected, p.id]);
            setQuery('');
          }}
        >
          <Plus aria-hidden="true" />
          {p.skuCode} {p.name}
        </Button>
      ))}
      {selected.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyHint}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {selected.map((id) => {
            const p = products.find((x) => x.id === id);
            return (
              <li
                key={id}
                className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm"
              >
                {p ? `${p.skuCode} ${p.name}` : id}
                <button
                  type="button"
                  aria-label={`${t.promoAdmin.remove} ${p?.name ?? id}`}
                  className="inline-flex size-6 items-center justify-center"
                  onClick={() => onChange(selected.filter((x) => x !== id))}
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type SimLine = { productId: string; qty: number };

/** Price a sample cart with the real engine. With a draft, the unsaved promotion is added to it. */
export function Simulator({
  outlets,
  products,
  draft,
}: {
  outlets: OutletDto[];
  products: ProductDto[];
  draft: Draft | null;
}) {
  const [outletId, setOutletId] = useState('');
  const [at, setAt] = useState(() => toLocal(new Date().toISOString()));
  const [lines, setLines] = useState<SimLine[]>([]);
  const [pick, setPick] = useState('');
  const [result, setResult] = useState<SimulateResultDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api<SimulateResultDto>('POST', '/promotions/simulate', {
          body: { outletId, at: fromLocal(at), lines, ...(draft ? { draft: bodyOf(draft) } : {}) },
        }),
      );
    } catch (e) {
      setResult(null);
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t.promoAdmin.sim.outlet}>
          <NativeSelect value={outletId} onChange={(e) => setOutletId(e.target.value)}>
            <option value="">{t.promoAdmin.sim.pickOutlet}</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.promoAdmin.sim.when}>
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-2">
        <Field label={t.promoAdmin.sim.addProduct}>
          <NativeSelect
            value={pick}
            onChange={(e) => {
              const id = e.target.value;
              setPick('');
              if (id && !lines.some((l) => l.productId === id))
                setLines([...lines, { productId: id, qty: 1 }]);
            }}
          >
            <option value="">{t.promoAdmin.sim.pickProduct}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.skuCode} {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {lines.map((l) => {
          const p = products.find((x) => x.id === l.productId);
          return (
            <div key={l.productId} className="grid grid-cols-[1fr_5rem_auto] items-center gap-2">
              <span className="truncate text-sm">{p ? `${p.skuCode} ${p.name}` : l.productId}</span>
              <Input
                aria-label={`${t.promoAdmin.sim.qty} ${p?.name ?? ''}`}
                inputMode="numeric"
                value={String(l.qty)}
                onChange={(e) =>
                  setLines(
                    lines.map((x) =>
                      x.productId === l.productId
                        ? { ...x, qty: Math.max(1, Number(digits(e.target.value)) || 1) }
                        : x,
                    ),
                  )
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${t.promoAdmin.remove} ${p?.name ?? ''}`}
                onClick={() => setLines(lines.filter((x) => x.productId !== l.productId))}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          );
        })}
      </div>
      <Button
        type="button"
        disabled={busy || !outletId || lines.length === 0}
        onClick={run}
        className="w-fit"
      >
        {t.promoAdmin.sim.run}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {result && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border p-3" data-testid="sim-result">
          <ul className="grid grid-cols-1 gap-1 text-sm">
            {result.lines.map((l) => (
              <li key={l.productId} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {formatNumber(l.qty)} × {l.name}
                </span>
                <span className="shrink-0 tabular-nums">{formatRupiah(l.total)}</span>
              </li>
            ))}
            {result.gifts.map((g) => (
              <li
                key={`${g.promotionName}-${g.name}`}
                className="flex justify-between gap-3 text-success"
              >
                <span>
                  {formatNumber(g.qty)} × {g.name}
                </span>
                <span>{t.sell.gift}</span>
              </li>
            ))}
          </ul>
          {result.explanations.length > 0 ? (
            <ul className="grid grid-cols-1 gap-1 rounded-lg bg-success-soft px-3 py-2 text-sm">
              {result.explanations.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t.promoAdmin.sim.noPromo}</p>
          )}
          <p className="text-sm text-muted-foreground">
            {t.promoAdmin.sim.running}: {result.running.map((r) => r.name).join(', ') || '-'}
          </p>
          <dl className="grid gap-1 tabular-nums">
            <div className="flex justify-between text-muted-foreground">
              <dt>{t.sell.subtotal}</dt>
              <dd>{formatRupiah(result.grossSubtotal)}</dd>
            </div>
            <div className="flex justify-between text-success">
              <dt>{t.sell.discount}</dt>
              <dd>-{formatRupiah(result.discountTotal)}</dd>
            </div>
            <div className="flex justify-between text-lg font-bold">
              <dt>{t.sell.total}</dt>
              <dd data-testid="sim-total">{formatRupiah(result.grandTotal)}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
