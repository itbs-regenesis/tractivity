'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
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
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PRODUCT_CHANNELS } from '@/domain/enums';
import { lacksRegenesisName } from '@/domain/master-names';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto, RegionDto } from '@/lib/api-schemas';
import { formatRupiah } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { CsvImportButton } from './csv-import';
import { NamePair } from './name-pair';
import { EmptyLine, Panel } from './panels';
import { SortableTable } from './sortable-table';

function FormDialog({
  title,
  onClose,
  onSave,
  disabled,
  children,
}: {
  title: string;
  onClose: () => void;
  onSave: () => Promise<void>;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        {children}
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
            disabled={busy || disabled}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onSave();
              } catch (e) {
                setError(describeError(e));
                setBusy(false);
              }
            }}
          >
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before an entry is switched off or on again, and says what that means. */
function useConfirmActive(kind: 'region' | 'outlet' | 'product') {
  const { confirm } = useConfirm();
  return (name: string, isActive: boolean) => {
    const values = { kind: t.confirm.master.kind[kind], name };
    return confirm({
      title: fill(
        isActive ? t.confirm.master.deactivateTitle : t.confirm.master.activateTitle,
        values,
      ),
      body: isActive ? t.confirm.master.deactivateBody : t.confirm.master.activateBody,
      confirmLabel: isActive
        ? t.confirm.master.deactivateConfirm
        : t.confirm.master.activateConfirm,
      tone: isActive ? 'danger' : 'default',
    });
  };
}

function RegionsTab() {
  const confirmActive = useConfirmActive('region');
  const [inactive, setInactive] = useState(false);
  const [edit, setEdit] = useState<RegionDto | 'new' | null>(null);
  const [name, setName] = useState('');
  const list = useAsync(
    () => api<{ items: RegionDto[] }>('GET', '/regions', { query: { includeInactive: inactive } }),
    [inactive],
  );
  const start = (r: RegionDto | 'new') => {
    setName(r === 'new' ? '' : r.name);
    setEdit(r);
  };
  return (
    <div className="grid gap-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={inactive}
            onChange={(e) => setInactive(e.target.checked)}
          />
          {t.dash.master.showInactive}
        </label>
        <div className="flex flex-wrap gap-2">
          <CsvImportButton
            endpoint="/regions/import"
            columns="name"
            title={`${t.dash.master.import}: ${t.dash.master.regions}`}
            onDone={list.reload}
          />
          <Button onClick={() => start('new')}>
            <Plus className="size-4" aria-hidden="true" />
            {t.dash.master.create}
          </Button>
        </div>
      </div>
      <Panel
        title={t.dash.master.regions}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.master.loadFailed}
      >
        {list.status === 'ready' ? (
          <SortableTable<RegionDto>
            caption={t.dash.master.regions}
            rows={list.data.items}
            rowKey={(r) => r.id}
            initialSort={{ key: 'name', direction: 'asc' }}
            empty={<EmptyLine title={t.dash.master.empty} hint={t.dash.master.emptyHint} />}
            columns={[
              {
                key: 'name',
                header: t.dash.master.name,
                sortValue: (r) => r.name,
                cell: (r) => (
                  <span>
                    {r.name}{' '}
                    {r.isDummy ? <Badge variant="outline">{t.dash.master.dummy}</Badge> : null}
                  </span>
                ),
              },
              {
                key: 'outlets',
                header: t.dash.master.outlets,
                align: 'right',
                sortValue: (r) => r.outletCount,
                cell: (r) => r.outletCount,
              },
              {
                key: 'bas',
                header: 'BA',
                align: 'right',
                sortValue: (r) => r.baCount,
                cell: (r) => r.baCount,
              },
              {
                key: 'active',
                header: t.common.status,
                cell: (r) => (
                  <Badge variant={r.isActive ? 'secondary' : 'outline'}>
                    {r.isActive ? t.dash.master.active : t.dash.master.inactive}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: t.common.actions,
                cell: (r) => (
                  <Button size="sm" variant="outline" onClick={() => start(r)}>
                    {t.dash.master.edit}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
      {edit ? (
        <FormDialog
          title={edit === 'new' ? t.dash.master.regions : `${t.dash.master.edit}: ${edit.name}`}
          onClose={() => setEdit(null)}
          disabled={name.trim().length < 2}
          onSave={async () => {
            if (edit === 'new') await api('POST', '/regions', { body: { name } });
            else await api('PATCH', `/regions/${edit.id}`, { body: { name } });
            setEdit(null);
            list.reload();
          }}
        >
          <Field label={t.dash.master.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          {edit !== 'new' ? (
            <Button
              variant="outline"
              onClick={async () => {
                if (!(await confirmActive(edit.name, edit.isActive))) return;
                await api('PATCH', `/regions/${edit.id}`, { body: { isActive: !edit.isActive } });
                setEdit(null);
                list.reload();
              }}
            >
              {edit.isActive ? t.dash.master.deactivate : t.dash.master.activate}
            </Button>
          ) : null}
        </FormDialog>
      ) : null}
    </div>
  );
}

function OutletsTab() {
  const confirmActive = useConfirmActive('outlet');
  const [inactive, setInactive] = useState(false);
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim(), 300);
  const [edit, setEdit] = useState<OutletDto | 'new' | null>(null);
  const [unnamedOnly, setUnnamedOnly] = useState(false);
  const [form, setForm] = useState({
    name: '',
    guardianName: '',
    reason: '',
    city: '',
    regionId: '',
    opensAt: '',
    closesAt: '',
  });
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const list = useAsync(
    () =>
      api<{ items: OutletDto[] }>('GET', '/outlets', {
        query: { limit: 100, includeInactive: inactive, ...(search && { q: search }) },
      }),
    [inactive, search],
  );
  const start = (o: OutletDto | 'new') => {
    setForm(
      o === 'new'
        ? {
            name: '',
            guardianName: '',
            reason: '',
            city: '',
            regionId: regions.status === 'ready' ? (regions.data.items[0]?.id ?? '') : '',
            opensAt: '',
            closesAt: '',
          }
        : {
            name: o.name,
            guardianName: o.guardianName,
            reason: '',
            city: o.city,
            regionId: o.regionId,
            opensAt: o.opensAt ?? '',
            closesAt: o.closesAt ?? '',
          },
    );
    setEdit(o);
  };
  return (
    <div className="grid gap-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label={t.dash.master.search}
            placeholder={t.dash.master.search}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-56"
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inactive}
              onChange={(e) => setInactive(e.target.checked)}
            />
            {t.dash.master.showInactive}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={unnamedOnly}
              onChange={(e) => setUnnamedOnly(e.target.checked)}
            />
            {t.dash.master.unnamedFilter}
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <CsvImportButton
            endpoint="/outlets/import"
            columns="region, nama, nama_guardian, city, opens_at, closes_at, is_active"
            title={`${t.dash.master.import}: ${t.dash.master.outlets}`}
            onDone={list.reload}
          />
          <Button onClick={() => start('new')}>
            <Plus className="size-4" aria-hidden="true" />
            {t.dash.master.create}
          </Button>
        </div>
      </div>
      <Panel
        title={t.dash.master.outlets}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.master.loadFailed}
      >
        {list.status === 'ready' ? (
          <SortableTable<OutletDto>
            caption={t.dash.master.outlets}
            rows={unnamedOnly ? list.data.items.filter(lacksRegenesisName) : list.data.items}
            rowKey={(r) => r.id}
            initialSort={{ key: 'name', direction: 'asc' }}
            empty={
              <EmptyLine
                title={q ? t.dash.master.noMatch : t.dash.master.empty}
                hint={t.dash.master.emptyHint}
              />
            }
            columns={[
              {
                key: 'name',
                header: t.dash.master.name,
                sortValue: (r) => r.name,
                cell: (r) => (
                  <span className="grid gap-1">
                    <NamePair ours={r.name} guardian={r.guardianName} />
                    <span className="flex flex-wrap gap-1">
                      {lacksRegenesisName(r) ? (
                        <Badge variant="outline">{t.dash.master.unnamed}</Badge>
                      ) : null}
                      {r.isDummy ? <Badge variant="outline">{t.dash.master.dummy}</Badge> : null}
                    </span>
                  </span>
                ),
              },
              {
                key: 'city',
                header: t.dash.master.city,
                sortValue: (r) => r.city,
                cell: (r) => r.city,
              },
              {
                key: 'region',
                header: t.dash.master.region,
                sortValue: (r) => r.regionName,
                cell: (r) => r.regionName,
              },
              {
                key: 'hours',
                header: `${t.dash.master.opensAt} - ${t.dash.master.closesAt}`,
                cell: (r) =>
                  r.opensAt || r.closesAt ? `${r.opensAt ?? '-'} - ${r.closesAt ?? '-'}` : '-',
              },
              {
                key: 'active',
                header: t.common.status,
                cell: (r) => (
                  <Badge variant={r.isActive ? 'secondary' : 'outline'}>
                    {r.isActive ? t.dash.master.active : t.dash.master.inactive}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: t.common.actions,
                cell: (r) => (
                  <Button size="sm" variant="outline" onClick={() => start(r)}>
                    {t.dash.master.edit}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
      {edit ? (
        <FormDialog
          title={edit === 'new' ? t.dash.master.outlets : `${t.dash.master.edit}: ${edit.name}`}
          onClose={() => setEdit(null)}
          disabled={
            form.name.trim().length < 2 ||
            form.city.trim().length < 2 ||
            !form.regionId ||
            (edit !== 'new' &&
              form.guardianName.trim() !== edit.guardianName &&
              form.reason.trim().length < 3)
          }
          onSave={async () => {
            const body = {
              name: form.name,
              city: form.city,
              regionId: form.regionId,
              opensAt: form.opensAt || null,
              closesAt: form.closesAt || null,
            };
            if (edit === 'new') {
              await api('POST', '/outlets', {
                body: {
                  ...body,
                  ...(form.guardianName.trim() && { guardianName: form.guardianName }),
                },
              });
            } else {
              const guardianChanged = form.guardianName.trim() !== edit.guardianName;
              await api('PATCH', `/outlets/${edit.id}`, {
                body: {
                  ...body,
                  ...(guardianChanged && {
                    guardianName: form.guardianName,
                    reason: form.reason,
                  }),
                },
              });
            }
            setEdit(null);
            list.reload();
          }}
        >
          <Field label={t.dash.master.ourName} hint={t.dash.master.ourNameHint}>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={120}
            />
          </Field>
          <Field label={t.dash.master.guardianName} hint={t.dash.master.guardianNameHint}>
            <Input
              value={form.guardianName}
              onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
              maxLength={120}
              placeholder={edit === 'new' ? form.name : undefined}
            />
          </Field>
          {edit !== 'new' && form.guardianName.trim() !== edit.guardianName ? (
            <Field label={t.dash.master.guardianReason} hint={t.dash.master.guardianReasonHint}>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                maxLength={300}
              />
            </Field>
          ) : null}
          <Field label={t.dash.master.city}>
            <Input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              maxLength={80}
            />
          </Field>
          <Field label={t.dash.master.region}>
            <NativeSelect
              value={form.regionId}
              onChange={(e) => setForm({ ...form, regionId: e.target.value })}
            >
              {regions.status === 'ready' &&
                regions.data.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.dash.master.opensAt} hint={t.dash.master.hoursHint}>
              <Input
                type="time"
                value={form.opensAt}
                onChange={(e) => setForm({ ...form, opensAt: e.target.value })}
              />
            </Field>
            <Field label={t.dash.master.closesAt}>
              <Input
                type="time"
                value={form.closesAt}
                onChange={(e) => setForm({ ...form, closesAt: e.target.value })}
              />
            </Field>
          </div>
          {edit !== 'new' ? (
            <Button
              variant="outline"
              onClick={async () => {
                if (!(await confirmActive(edit.name, edit.isActive))) return;
                await api('PATCH', `/outlets/${edit.id}`, { body: { isActive: !edit.isActive } });
                setEdit(null);
                list.reload();
              }}
            >
              {edit.isActive ? t.dash.master.deactivate : t.dash.master.activate}
            </Button>
          ) : null}
        </FormDialog>
      ) : null}
    </div>
  );
}

function ProductsTab() {
  const confirmActive = useConfirmActive('product');
  const [inactive, setInactive] = useState(false);
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim(), 300);
  const [edit, setEdit] = useState<ProductDto | 'new' | null>(null);
  const [unnamedOnly, setUnnamedOnly] = useState(false);
  const [form, setForm] = useState({
    name: '',
    guardianName: '',
    reason: '',
    range: '',
    channel: 'RETAIL' as ProductDto['channel'],
    rrp: '',
    barcode: '',
  });
  const list = useAsync(
    () =>
      api<{ items: ProductDto[] }>('GET', '/products', {
        query: { limit: 100, includeInactive: inactive, ...(search && { q: search }) },
      }),
    [inactive, search],
  );
  const start = (p: ProductDto | 'new') => {
    setForm(
      p === 'new'
        ? {
            name: '',
            guardianName: '',
            reason: '',
            range: '',
            channel: 'RETAIL',
            rrp: '',
            barcode: '',
          }
        : {
            name: p.name,
            guardianName: p.guardianName,
            reason: '',
            range: p.range,
            channel: p.channel,
            rrp: p.rrpIdr === null ? '' : String(p.rrpIdr),
            barcode: p.barcodeEan ?? '',
          },
    );
    setEdit(p);
  };
  return (
    <div className="grid gap-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label={t.dash.master.search}
            placeholder={t.dash.master.search}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-56"
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inactive}
              onChange={(e) => setInactive(e.target.checked)}
            />
            {t.dash.master.showInactive}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={unnamedOnly}
              onChange={(e) => setUnnamedOnly(e.target.checked)}
            />
            {t.dash.master.unnamedFilter}
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <CsvImportButton
            endpoint="/products/import"
            columns="range, nama, nama_guardian, channel, rrp_idr, barcode_ean, is_active"
            title={`${t.dash.master.import}: ${t.dash.master.products}`}
            onDone={list.reload}
          />
          <Button onClick={() => start('new')}>
            <Plus className="size-4" aria-hidden="true" />
            {t.dash.master.create}
          </Button>
        </div>
      </div>
      <Panel
        title={t.dash.master.products}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.master.loadFailed}
      >
        {list.status === 'ready' ? (
          <SortableTable<ProductDto>
            caption={t.dash.master.products}
            rows={unnamedOnly ? list.data.items.filter(lacksRegenesisName) : list.data.items}
            rowKey={(r) => r.id}
            initialSort={{ key: 'range', direction: 'asc' }}
            empty={
              <EmptyLine
                title={q ? t.dash.master.noMatch : t.dash.master.empty}
                hint={t.dash.master.emptyHint}
              />
            }
            columns={[
              {
                key: 'range',
                header: t.dash.master.range,
                sortValue: (r) => r.range,
                cell: (r) => r.range,
              },
              {
                key: 'name',
                header: t.dash.master.name,
                sortValue: (r) => r.name,
                cell: (r) => (
                  <span className="grid gap-1">
                    <NamePair ours={r.name} guardian={r.guardianName} />
                    {lacksRegenesisName(r) ? (
                      <Badge variant="outline" className="w-fit">
                        {t.dash.master.unnamed}
                      </Badge>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'channel',
                header: t.dash.master.channel,
                sortValue: (r) => r.channel,
                cell: (r) => r.channel,
              },
              {
                key: 'rrp',
                header: t.dash.master.rrp,
                align: 'right',
                sortValue: (r) => r.rrpIdr ?? -1,
                cell: (r) => (r.rrpIdr === null ? '-' : formatRupiah(r.rrpIdr)),
              },
              {
                key: 'active',
                header: t.common.status,
                cell: (r) => (
                  <Badge variant={r.isActive ? 'secondary' : 'outline'}>
                    {r.isActive ? t.dash.master.active : t.dash.master.inactive}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: t.common.actions,
                cell: (r) => (
                  <Button size="sm" variant="outline" onClick={() => start(r)}>
                    {t.dash.master.edit}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
      {edit ? (
        <FormDialog
          title={edit === 'new' ? t.dash.master.products : `${t.dash.master.edit}: ${edit.name}`}
          onClose={() => setEdit(null)}
          disabled={
            form.name.trim().length < 2 ||
            form.range.trim().length < 1 ||
            (edit !== 'new' &&
              form.guardianName.trim() !== edit.guardianName &&
              form.reason.trim().length < 3)
          }
          onSave={async () => {
            const body = {
              name: form.name,
              range: form.range.toUpperCase(),
              channel: form.channel,
              rrpIdr: form.rrp === '' ? null : Number(form.rrp),
              barcodeEan: form.barcode === '' ? null : form.barcode,
            };
            if (edit === 'new') {
              await api('POST', '/products', {
                body: {
                  ...body,
                  ...(form.guardianName.trim() && { guardianName: form.guardianName }),
                },
              });
            } else {
              const guardianChanged = form.guardianName.trim() !== edit.guardianName;
              await api('PATCH', `/products/${edit.id}`, {
                body: {
                  ...body,
                  ...(guardianChanged && { guardianName: form.guardianName, reason: form.reason }),
                },
              });
            }
            setEdit(null);
            list.reload();
          }}
        >
          <Field label={t.dash.master.ourName} hint={t.dash.master.ourNameHint}>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={160}
            />
          </Field>
          <Field label={t.dash.master.guardianName} hint={t.dash.master.guardianNameHint}>
            <Input
              value={form.guardianName}
              onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
              maxLength={160}
              placeholder={edit === 'new' ? form.name : undefined}
            />
          </Field>
          {edit !== 'new' && form.guardianName.trim() !== edit.guardianName ? (
            <Field label={t.dash.master.guardianReason} hint={t.dash.master.guardianReasonHint}>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                maxLength={300}
              />
            </Field>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.dash.master.range}>
              <Input
                value={form.range}
                onChange={(e) => setForm({ ...form, range: e.target.value })}
                maxLength={60}
              />
            </Field>
            <Field label={t.dash.master.channel}>
              <NativeSelect
                value={form.channel}
                onChange={(e) =>
                  setForm({ ...form, channel: e.target.value as ProductDto['channel'] })
                }
              >
                {PRODUCT_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label={t.dash.master.rrp} hint={t.dash.master.rrpHint}>
            <Input
              type="number"
              min={0}
              value={form.rrp}
              onChange={(e) => setForm({ ...form, rrp: e.target.value })}
            />
          </Field>
          <Field label={t.dash.master.barcode}>
            <Input
              inputMode="numeric"
              value={form.barcode}
              onChange={(e) =>
                setForm({ ...form, barcode: e.target.value.replace(/\D/g, '').slice(0, 13) })
              }
            />
          </Field>
          {edit !== 'new' ? (
            <Button
              variant="outline"
              onClick={async () => {
                if (!(await confirmActive(edit.name, edit.isActive))) return;
                await api('PATCH', `/products/${edit.id}`, { body: { isActive: !edit.isActive } });
                setEdit(null);
                list.reload();
              }}
            >
              {edit.isActive ? t.dash.master.deactivate : t.dash.master.activate}
            </Button>
          ) : null}
        </FormDialog>
      ) : null}
    </div>
  );
}

export function MasterScreen() {
  return (
    <div className="grid gap-6">
      <PageHeader title={t.dash.master.title} />
      <Tabs defaultValue="regions">
        <TabsList>
          <TabsTrigger value="regions">{t.dash.master.regions}</TabsTrigger>
          <TabsTrigger value="outlets">{t.dash.master.outlets}</TabsTrigger>
          <TabsTrigger value="products">{t.dash.master.products}</TabsTrigger>
        </TabsList>
        <TabsContent value="regions">
          <RegionsTab />
        </TabsContent>
        <TabsContent value="outlets">
          <OutletsTab />
        </TabsContent>
        <TabsContent value="products">
          <ProductsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

void fill;
