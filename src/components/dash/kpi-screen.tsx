'use client';

import { History as HistoryIcon, Pencil, Plus, Power } from 'lucide-react';
import { useRef, useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { useDiscardGuard } from '@/components/feedback/use-discard-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import type { BusinessDate } from '@/domain/dates';
import {
  KPI_METRICS,
  KPI_PERIODS,
  type KpiMetric,
  type KpiPeriod,
  TARGET_SCOPES,
  type TargetScope,
} from '@/domain/enums';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto, UserDto } from '@/lib/api-schemas';
import type { KpiDto, TargetDto } from '@/lib/api-schemas-kpi';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { EmptyLine, Panel } from './panels';

type KpiDialog =
  | { kind: 'create' }
  | { kind: 'edit'; kpi: KpiDto }
  | { kind: 'deactivate'; kpi: KpiDto }
  | { kind: 'target'; kpi: KpiDto }
  | { kind: 'editTarget'; kpi: KpiDto; target: TargetDto }
  | { kind: 'deactivateTarget'; kpi: KpiDto; target: TargetDto };

function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
      {text}
    </p>
  ) : null;
}

function KpiForm({
  today,
  kpi,
  ranges,
  products,
  onClose,
  onDone,
}: {
  today: BusinessDate;
  kpi: KpiDto | null;
  ranges: string[];
  products: ProductDto[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(kpi?.name ?? '');
  const [metric, setMetric] = useState<KpiMetric>(kpi?.metric ?? 'unit_terjual');
  const [period, setPeriod] = useState<KpiPeriod>(kpi?.period ?? 'MONTHLY');
  const [filterBy, setFilterBy] = useState<'product' | 'range'>(
    kpi?.productId ? 'product' : 'range',
  );
  const [productId, setProductId] = useState(kpi?.productId ?? '');
  const [productRange, setProductRange] = useState(kpi?.productRange ?? '');
  const [from, setFrom] = useState<string>(today);
  const [retro, setRetro] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const perSku = metric === 'unit_terjual_per_sku';
  const past = from < today;
  const { confirm } = useConfirm();
  const initial = useRef(
    JSON.stringify([name, metric, period, filterBy, productId, productRange, from]),
  );
  const dirty =
    JSON.stringify([name, metric, period, filterBy, productId, productRange, from]) !==
      initial.current ||
    reason !== '' ||
    retro;
  const requestClose = useDiscardGuard(dirty && !busy, onClose);

  async function save() {
    const retroactive = past && retro;
    const values = { name: name.trim(), date: formatBusinessDate(from, 'long') };
    const ok = await confirm(
      retroactive
        ? {
            title: fill(t.confirm.kpi.retroTitle, values),
            body: fill(t.confirm.kpi.retroBody, values),
            confirmLabel: t.confirm.kpi.retroConfirm,
            tone: 'danger',
          }
        : kpi
          ? {
              title: fill(t.confirm.kpi.editTitle, values),
              body: fill(t.confirm.kpi.editBody, values),
              confirmLabel: t.confirm.kpi.createConfirm,
            }
          : {
              title: fill(t.confirm.kpi.createTitle, values),
              body: fill(t.confirm.kpi.createBody, values),
              confirmLabel: t.confirm.kpi.createConfirm,
            },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const filter = perSku
      ? filterBy === 'product'
        ? { productId, productRange: null }
        : { productId: null, productRange }
      : { productId: null, productRange: null };
    try {
      if (kpi) {
        await api('PATCH', `/kpis/${kpi.seriesId}`, {
          body: {
            name,
            metric,
            ...(period !== kpi.period && { period }),
            ...filter,
            effectiveFrom: from,
            ...(past && { retroactive: retro, reason }),
          },
        });
      } else {
        await api('POST', '/kpis', { body: { name, metric, period, ...filter, validFrom: from } });
      }
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const invalid =
    name.trim().length < 2 ||
    (perSku && (filterBy === 'product' ? !productId : !productRange)) ||
    (past && (!retro || reason.trim().length < 3));
  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{kpi ? t.dash.kpi.editTitle : t.dash.kpi.createTitle}</DialogTitle>
          <DialogDescription>{t.dash.kpi.hint}</DialogDescription>
        </DialogHeader>
        <Field label={t.dash.kpi.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Field label={t.dash.kpi.metric} hint={t.kpi.metricHint[metric]}>
          <NativeSelect value={metric} onChange={(e) => setMetric(e.target.value as KpiMetric)}>
            {KPI_METRICS.map((m) => (
              <option key={m} value={m}>
                {t.kpi.metric[m]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.dash.kpi.period}>
          <NativeSelect
            value={period}
            onChange={(e) => setPeriod(e.target.value as KpiPeriod)}
            disabled={kpi?.period === 'RANGE'}
          >
            {KPI_PERIODS.filter((p) => !kpi || (kpi.period === 'RANGE') === (p === 'RANGE')).map(
              (p) => (
                <option key={p} value={p}>
                  {t.kpi.period[p]}
                </option>
              ),
            )}
          </NativeSelect>
        </Field>
        {perSku ? (
          <div className="grid gap-3 rounded-lg border p-3">
            <Field label={t.dash.kpi.filterBy}>
              <NativeSelect
                value={filterBy}
                onChange={(e) => setFilterBy(e.target.value as 'product' | 'range')}
              >
                <option value="product">{t.dash.kpi.byProduct}</option>
                <option value="range">{t.dash.kpi.byRange}</option>
              </NativeSelect>
            </Field>
            {filterBy === 'product' ? (
              <Field label={t.dash.kpi.product}>
                <NativeSelect value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">{t.dash.sales.pickProduct}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : (
              <Field label={t.dash.kpi.productRange}>
                <NativeSelect
                  value={productRange}
                  onChange={(e) => setProductRange(e.target.value)}
                >
                  <option value="">{t.dash.sales.pickProduct}</option>
                  {ranges.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
        ) : null}
        <Field
          label={kpi ? t.dash.kpi.effectiveFrom : t.dash.kpi.validFrom}
          hint={
            kpi
              ? t.dash.kpi.changedNote.replace('{date}', formatBusinessDate(from, 'short'))
              : undefined
          }
        >
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        {past ? (
          <div className="grid gap-3 rounded-lg bg-warning-soft p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={retro}
                onChange={(e) => setRetro(e.target.checked)}
              />
              <span>
                <span className="font-medium">{t.dash.kpi.retroactive}</span>
                <span className="block text-xs text-muted-foreground">
                  {t.dash.kpi.retroactiveHint}
                </span>
              </span>
            </label>
            <Field label={t.dash.kpi.reason}>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <ErrorLine text={error} />
        <DialogFooter>
          <Button variant="outline" onClick={requestClose}>
            {t.common.cancel}
          </Button>
          <Button disabled={busy || invalid} onClick={save}>
            {t.dash.kpi.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TargetForm({
  today,
  kpi,
  target,
  bas,
  outlets,
  onClose,
  onDone,
}: {
  today: BusinessDate;
  kpi: KpiDto;
  target: TargetDto | null;
  bas: UserDto[];
  outlets: OutletDto[];
  onClose: () => void;
  onDone: (message?: string) => void;
}) {
  const [scope, setScope] = useState<TargetScope>(target?.scope ?? 'BA');
  const [baIds, setBaIds] = useState<string[]>(target?.baId ? [target.baId] : []);
  const [outletIds, setOutletIds] = useState<string[]>(target?.outletId ? [target.outletId] : []);
  const [value, setValue] = useState(target ? String(target.value) : '');
  const [weight, setWeight] = useState(String(target?.weight ?? 1));
  const [cap, setCap] = useState(String(target?.capPct ?? 100));
  const [proportional, setProportional] = useState(target?.proportional ?? false);
  const [rangeStart, setRangeStart] = useState<string>(target?.rangeStart ?? today);
  const [rangeEnd, setRangeEnd] = useState<string>(target?.rangeEnd ?? today);
  const [from, setFrom] = useState<string>(today);
  const [retro, setRetro] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isRange = kpi.period === 'RANGE';
  const past = Boolean(target) && from < today;
  const needBas = scope === 'BA' || scope === 'BA_OUTLET';
  const needOutlets = scope === 'OUTLET' || scope === 'BA_OUTLET';
  const { confirm } = useConfirm();
  const snapshot = () =>
    JSON.stringify([
      scope,
      baIds,
      outletIds,
      value,
      weight,
      cap,
      proportional,
      rangeStart,
      rangeEnd,
      from,
    ]);
  const initial = useRef(snapshot());
  const dirty = snapshot() !== initial.current || reason !== '' || retro;
  const requestClose = useDiscardGuard(dirty && !busy, onClose);

  async function save() {
    const date = formatBusinessDate(from, 'long');
    const destinations = needBas ? baIds.length : needOutlets ? outletIds.length : 1;
    const retroactive = past && retro;
    const ok = await confirm(
      retroactive
        ? {
            title: t.confirm.target.retroTitle,
            body: fill(t.confirm.target.retroBody, { date }),
            confirmLabel: t.confirm.target.retroConfirm,
            tone: 'danger',
          }
        : target
          ? {
              title: t.confirm.target.editTitle,
              body: fill(t.confirm.target.editBody, { date }),
              confirmLabel: t.confirm.target.createConfirm,
            }
          : destinations > 1
            ? {
                title: fill(t.confirm.target.copyTitle, { n: destinations }),
                body: fill(t.confirm.target.copyBody, { date }),
                confirmLabel: t.confirm.target.copyConfirm,
              }
            : {
                title: t.confirm.target.createTitle,
                body: fill(t.confirm.target.createBody, { n: destinations, date }),
                confirmLabel: t.confirm.target.createConfirm,
              },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      if (target) {
        await api('PATCH', `/targets/${target.id}`, {
          body: {
            value: Number(value),
            weight: Number(weight),
            capPct: Number(cap),
            proportional,
            ...(isRange && { rangeEnd }),
            effectiveFrom: from,
            ...(past && { retroactive: retro, reason }),
          },
        });
        onDone();
      } else {
        const result = await api<{ created: TargetDto[]; skipped: unknown[] }>('POST', '/targets', {
          body: {
            seriesId: kpi.seriesId,
            scope,
            baIds: needBas ? baIds : [],
            outletIds: needOutlets ? outletIds : [],
            value: Number(value),
            weight: Number(weight),
            capPct: Number(cap),
            proportional,
            ...(isRange && { rangeStart, rangeEnd }),
            validFrom: from,
          },
        });
        const note = [
          fill(t.dash.kpi.created, { n: result.created.length }),
          result.skipped.length ? fill(t.dash.kpi.skipped, { n: result.skipped.length }) : '',
        ]
          .filter(Boolean)
          .join(' ');
        onDone(note);
      }
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (list: string[], id: string, on: boolean) =>
    on ? [...list, id] : list.filter((x) => x !== id);
  const invalid =
    !(Number(value) > 0) ||
    !(Number(weight) >= 1) ||
    !(Number(cap) >= 1) ||
    (!target && needBas && baIds.length === 0) ||
    (!target && needOutlets && outletIds.length === 0) ||
    (past && (!retro || reason.trim().length < 3));
  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {target ? t.dash.kpi.editTargetTitle : t.dash.kpi.addTargetTitle}
          </DialogTitle>
          <DialogDescription>
            {kpi.name}, {t.kpi.period[kpi.period]}
          </DialogDescription>
        </DialogHeader>
        {!target ? (
          <>
            <Field label={t.dash.kpi.scope} hint={t.dash.kpi.scopeHint}>
              <NativeSelect value={scope} onChange={(e) => setScope(e.target.value as TargetScope)}>
                {TARGET_SCOPES.map((s) => (
                  <option key={s} value={s}>
                    {t.dash.kpi.scopeName[s]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {needBas ? (
              <fieldset className="grid gap-1 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">{t.dash.kpi.bas}</legend>
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={baIds.length === bas.length && bas.length > 0}
                    onChange={(e) => setBaIds(e.target.checked ? bas.map((b) => b.id) : [])}
                  />
                  {t.dash.kpi.allBas}
                </label>
                <div className="grid max-h-40 gap-0.5 overflow-y-auto sm:grid-cols-2">
                  {bas.map((b) => (
                    <label key={b.id} className="flex min-h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={baIds.includes(b.id)}
                        onChange={(e) => setBaIds(toggle(baIds, b.id, e.target.checked))}
                      />
                      {b.fullName}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            {needOutlets ? (
              <fieldset className="grid gap-1 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">{t.dash.kpi.outlets}</legend>
                <div className="grid max-h-40 gap-0.5 overflow-y-auto sm:grid-cols-2">
                  {outlets.map((o) => (
                    <label key={o.id} className="flex min-h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={outletIds.includes(o.id)}
                        onChange={(e) => setOutletIds(toggle(outletIds, o.id, e.target.checked))}
                      />
                      {o.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t.dash.kpi.scopeName[target.scope]}
            {target.baName ? `: ${target.baName}` : ''}
            {target.outletName ? `, ${target.outletName}` : ''}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={`${t.dash.kpi.value} (${t.kpi.unit[kpi.metric]})`}>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <Field label={t.dash.kpi.weight}>
            <Input
              type="number"
              min={1}
              max={1000}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </Field>
          <Field label={t.dash.kpi.cap}>
            <Input
              type="number"
              min={1}
              max={1000}
              value={cap}
              onChange={(e) => setCap(e.target.value)}
            />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          {t.dash.kpi.weightHint} {t.dash.kpi.capHint}
        </p>
        {isRange ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.dash.kpi.rangeStart}>
              <Input
                type="date"
                value={rangeStart}
                disabled={Boolean(target)}
                onChange={(e) => setRangeStart(e.target.value)}
              />
            </Field>
            <Field label={t.dash.kpi.rangeEnd}>
              <Input type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={proportional}
            onChange={(e) => setProportional(e.target.checked)}
          />
          <span>
            <span className="font-medium">{t.dash.kpi.proportional}</span>
            <span className="block text-xs text-muted-foreground">
              {t.dash.kpi.proportionalHint}
            </span>
          </span>
        </label>
        <Field label={target ? t.dash.kpi.effectiveFrom : t.dash.kpi.validFrom}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        {past ? (
          <div className="grid gap-3 rounded-lg bg-warning-soft p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={retro}
                onChange={(e) => setRetro(e.target.checked)}
              />
              <span>
                <span className="font-medium">{t.dash.kpi.retroactive}</span>
                <span className="block text-xs text-muted-foreground">
                  {t.dash.kpi.retroactiveHint}
                </span>
              </span>
            </label>
            <Field label={t.dash.kpi.reason}>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <ErrorLine text={error} />
        <DialogFooter>
          <Button variant="outline" onClick={requestClose}>
            {t.common.cancel}
          </Button>
          <Button disabled={busy || invalid} onClick={save}>
            {t.dash.kpi.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeactivateDialog({
  today,
  title,
  onClose,
  onConfirm,
}: {
  today: BusinessDate;
  title: string;
  onClose: () => void;
  onConfirm: (effectiveFrom: string, reason: string) => Promise<void>;
}) {
  const [from, setFrom] = useState<string>(today);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const past = from < today;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t.dash.kpi.deactivateHint}</DialogDescription>
        </DialogHeader>
        <Field label={t.dash.kpi.effectiveFrom}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        {past ? (
          <Field label={t.dash.kpi.reason} hint={t.dash.kpi.needReason}>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        ) : null}
        <ErrorLine text={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={busy || (past && reason.trim().length < 3)}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm(from, reason);
              } catch (e) {
                setError(describeError(e));
                setBusy(false);
              }
            }}
          >
            {t.dash.kpi.deactivate}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistorySheet({ kpi, onClose }: { kpi: KpiDto; onClose: () => void }) {
  const history = useAsync(
    () =>
      api<{
        versions: Array<{
          id: string;
          name: string;
          metric: KpiMetric;
          period: KpiPeriod;
          productName: string | null;
          productRange: string | null;
          validFrom: string;
          validTo: string | null;
        }>;
        targets: TargetDto[];
      }>('GET', `/kpis/${kpi.seriesId}/history`),
    [kpi.seriesId],
  );
  const span = (from: string, to: string | null) =>
    fill(t.dash.kpi.versionRange, {
      from: formatBusinessDate(from, 'short'),
      to: to ? formatBusinessDate(to, 'short') : t.dash.kpi.open,
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{fill(t.dash.kpi.historyTitle, { name: kpi.name })}</SheetTitle>
          <SheetDescription>{t.dash.kpi.hint}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-4 px-4 pb-6">
          {history.status === 'loading' ? <Skeleton className="h-32 w-full" /> : null}
          {history.status === 'ready' ? (
            <>
              <section className="grid gap-2">
                <h3 className="font-semibold">{t.dash.kpi.historyKpi}</h3>
                <ul className="grid gap-1.5">
                  {history.data.versions.map((v) => (
                    <li key={v.id} className="rounded-lg border px-3 py-2 text-sm">
                      <p className="font-medium">
                        {v.name}: {t.kpi.metric[v.metric]}, {t.kpi.period[v.period]}
                        {v.productName
                          ? `, ${v.productName}`
                          : v.productRange
                            ? `, ${v.productRange}`
                            : ''}
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        {span(v.validFrom, v.validTo)}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="grid gap-2">
                <h3 className="font-semibold">{t.dash.kpi.historyTargets}</h3>
                <ul className="grid gap-1.5">
                  {history.data.targets.map((tg) => (
                    <li key={tg.id} className="rounded-lg border px-3 py-2 text-sm">
                      <p className="font-medium">
                        {formatAmount(tg.value)} {t.kpi.unit[kpi.metric]}
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          {t.dash.kpi.scopeName[tg.scope]}
                          {tg.baName ? `: ${tg.baName}` : ''}
                          {tg.outletName ? `, ${tg.outletName}` : ''}
                        </span>
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        {span(tg.validFrom, tg.validTo)} ·{' '}
                        {fill(t.dash.kpi.weightShort, { n: tg.weight })} ·{' '}
                        {fill(t.dash.kpi.capShort, { n: tg.capPct })}
                        {tg.proportional ? ` · ${t.dash.kpi.proportionalShort}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function KpiScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const [showInactive, setShowInactive] = useState(false);
  const [dialog, setDialog] = useState<KpiDialog | null>(null);
  const [history, setHistory] = useState<KpiDto | null>(null);

  const list = useAsync(
    () => api<{ items: KpiDto[] }>('GET', '/kpis', { query: { includeInactive: showInactive } }),
    [showInactive],
  );
  const bas = useAsync(
    () => api<{ items: UserDto[] }>('GET', '/users', { query: { role: 'BA', limit: 100 } }),
    [],
  );
  const outlets = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );
  const products = useAsync(
    () => api<{ items: ProductDto[] }>('GET', '/products', { query: { limit: 100 } }),
    [],
  );
  const ranges = useAsync(() => api<{ ranges: string[] }>('GET', '/products/ranges'), []);

  const { toast } = useToast();

  function done(message?: string) {
    setDialog(null);
    toast({ tone: 'success', title: message ?? t.dash.master.saved });
    list.reload();
  }

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.dash.kpi.title}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.dash.kpi.hint}</p>
          {!isManager ? (
            <p className="text-sm text-muted-foreground">{t.dash.kpi.viewOnly}</p>
          ) : null}
        </div>
        {isManager ? (
          <Button onClick={() => setDialog({ kind: 'create' })}>
            <Plus className="size-4" aria-hidden="true" />
            {t.dash.kpi.create}
          </Button>
        ) : null}
      </header>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4"
          checked={showInactive}
          onChange={(e) => setShowInactive(e.target.checked)}
        />
        {t.dash.kpi.showInactive}
      </label>

      <Panel
        title={t.dash.kpi.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.kpi.loadFailed}
      >
        {list.status === 'ready' ? (
          list.data.items.length === 0 ? (
            <EmptyLine title={t.dash.kpi.empty} hint={t.dash.kpi.emptyHint} />
          ) : (
            <ul className="grid gap-4">
              {list.data.items.map((kpi) => (
                <li key={kpi.seriesId}>
                  <Card flat className="gap-3 py-4">
                    <CardContent className="grid gap-3 px-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold">{kpi.name}</h2>
                          <p className="text-sm text-muted-foreground">
                            {t.kpi.metric[kpi.metric]}, {t.kpi.period[kpi.period]}
                            {kpi.productName
                              ? `, ${kpi.productName}`
                              : kpi.productRange
                                ? `, ${kpi.productRange}`
                                : ''}
                          </p>
                          <p className="mt-1 flex flex-wrap gap-2">
                            <Badge variant={kpi.isActive ? 'secondary' : 'outline'}>
                              {kpi.isActive ? t.dash.kpi.active : t.dash.kpi.inactive}
                            </Badge>
                            <span className="num text-xs text-muted-foreground">
                              {fill(t.dash.kpi.from, {
                                date: formatBusinessDate(kpi.validFrom, 'short'),
                              })}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setHistory(kpi)}>
                            <HistoryIcon className="size-4" aria-hidden="true" />
                            {t.dash.kpi.history}
                          </Button>
                          {isManager && kpi.isActive ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDialog({ kind: 'edit', kpi })}
                              >
                                <Pencil className="size-4" aria-hidden="true" />
                                {t.common.edit}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDialog({ kind: 'target', kpi })}
                              >
                                <Plus className="size-4" aria-hidden="true" />
                                {t.dash.kpi.addTarget}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDialog({ kind: 'deactivate', kpi })}
                              >
                                <Power className="size-4" aria-hidden="true" />
                                {t.dash.kpi.deactivate}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <div className="grid gap-1.5">
                        <h3 className="text-sm font-semibold">{t.dash.kpi.targets}</h3>
                        {kpi.targets.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t.dash.kpi.noTargets}</p>
                        ) : (
                          <ul className="grid gap-1.5">
                            {kpi.targets.map((tg) => (
                              <li
                                key={tg.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                              >
                                <span>
                                  <span className="num font-semibold">
                                    {formatAmount(tg.value)} {t.kpi.unit[kpi.metric]}
                                  </span>
                                  <span className="ml-2 text-muted-foreground">
                                    {t.dash.kpi.scopeName[tg.scope]}
                                    {tg.baName ? `: ${tg.baName}` : ''}
                                    {tg.outletName ? `, ${tg.outletName}` : ''}
                                    {tg.rangeStart && tg.rangeEnd
                                      ? `, ${formatBusinessDate(tg.rangeStart, 'short')} - ${formatBusinessDate(tg.rangeEnd, 'short')}`
                                      : ''}
                                  </span>
                                  <span className="num ml-2 text-xs text-muted-foreground">
                                    {fill(t.dash.kpi.weightShort, { n: tg.weight })},{' '}
                                    {fill(t.dash.kpi.capShort, { n: tg.capPct })}
                                    {tg.proportional ? `, ${t.dash.kpi.proportionalShort}` : ''}
                                    {tg.validTo
                                      ? `, ${fill(t.dash.kpi.untilDate, { date: formatBusinessDate(tg.validTo, 'short') })}`
                                      : ''}
                                  </span>
                                </span>
                                {isManager && kpi.isActive && !tg.validTo ? (
                                  <span className="flex gap-1">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setDialog({ kind: 'editTarget', kpi, target: tg })
                                      }
                                    >
                                      {t.dash.kpi.editTarget}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        setDialog({ kind: 'deactivateTarget', kpi, target: tg })
                                      }
                                    >
                                      {t.dash.kpi.deactivate}
                                    </Button>
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Panel>

      {dialog?.kind === 'create' || dialog?.kind === 'edit' ? (
        <KpiForm
          today={today}
          kpi={dialog.kind === 'edit' ? dialog.kpi : null}
          ranges={ranges.status === 'ready' ? ranges.data.ranges : []}
          products={products.status === 'ready' ? products.data.items : []}
          onClose={() => setDialog(null)}
          onDone={() => done()}
        />
      ) : null}
      {dialog?.kind === 'target' || dialog?.kind === 'editTarget' ? (
        <TargetForm
          today={today}
          kpi={dialog.kpi}
          target={dialog.kind === 'editTarget' ? dialog.target : null}
          bas={bas.status === 'ready' ? bas.data.items.filter((b) => b.isActive) : []}
          outlets={outlets.status === 'ready' ? outlets.data.items : []}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      ) : null}
      {dialog?.kind === 'deactivate' ? (
        <DeactivateDialog
          today={today}
          title={t.dash.kpi.deactivateTitle}
          onClose={() => setDialog(null)}
          onConfirm={async (effectiveFrom, reason) => {
            await api('POST', `/kpis/${dialog.kpi.seriesId}/deactivate`, {
              body: { effectiveFrom, ...(reason && { reason }) },
            });
            done();
          }}
        />
      ) : null}
      {dialog?.kind === 'deactivateTarget' ? (
        <DeactivateDialog
          today={today}
          title={t.dash.kpi.deactivate}
          onClose={() => setDialog(null)}
          onConfirm={async (effectiveFrom, reason) => {
            await api('POST', `/targets/${dialog.target.id}/deactivate`, {
              body: { effectiveFrom, ...(reason && { reason }) },
            });
            done();
          }}
        />
      ) : null}
      {history ? <HistorySheet kpi={history} onClose={() => setHistory(null)} /> : null}
    </div>
  );
}
