'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Segmented } from '@/components/ui/segmented';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto, ProductDto } from '@/lib/api-schemas';
import { newClientUuid } from '@/lib/client-uuid';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { FormDialog } from './form-dialog';

const m = t.admin.movement;

export type MovementPreset = {
  kind?: 'DELIVERY' | 'TRANSFER';
  fromOutletId?: string;
  toOutletId?: string;
  productId?: string;
  qty?: number;
};

type Line = { id: string; productId: string; qty: string };

/**
 * Records goods that came into a store, or units moved between two stores (D139). It changes no
 * count: the live stock adds and takes the units after the last count of the store. A hint from the
 * product view opens it already filled in.
 */
export function MovementDialog({
  preset,
  onClose,
  onSaved,
}: {
  preset?: MovementPreset;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const clientUuid = useRef(newClientUuid());
  const outlets = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );
  const products = useAsync(
    () => api<{ items: ProductDto[] }>('GET', '/products', { query: { limit: 100 } }),
    [],
  );
  const [kind, setKind] = useState<'DELIVERY' | 'TRANSFER'>(preset?.kind ?? 'DELIVERY');
  const [from, setFrom] = useState(preset?.fromOutletId ?? '');
  const [to, setTo] = useState(preset?.toOutletId ?? '');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([
    {
      id: newClientUuid(),
      productId: preset?.productId ?? '',
      qty: preset?.qty ? String(preset.qty) : '',
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stores = outlets.status === 'ready' ? outlets.data.items.filter((o) => o.isActive) : [];
  const list = products.status === 'ready' ? products.data.items.filter((p) => p.isActive) : [];
  const setLine = (id: string, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  async function save() {
    setError(null);
    if (!to || (kind === 'TRANSFER' && !from)) return setError(m.needStores);
    if (kind === 'TRANSFER' && from === to) return setError(m.sameStore);
    const items = lines
      .filter((l) => l.productId && Number(l.qty) > 0)
      .map((l) => ({ productId: l.productId, qty: Math.round(Number(l.qty)) }));
    if (items.length === 0 || new Set(items.map((i) => i.productId)).size !== items.length) {
      return setError(m.needLines);
    }
    setBusy(true);
    try {
      await api('POST', '/stock-movements', {
        body: {
          clientUuid: clientUuid.current,
          kind,
          ...(kind === 'TRANSFER' && { fromOutletId: from }),
          toOutletId: to,
          clientTime: new Date().toISOString(),
          ...(note.trim() && { note: note.trim() }),
          items,
        },
      });
      toast({ tone: 'success', title: m.saved });
      onSaved();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  const storeOptions = (
    <>
      <option value="">{t.common.choose}</option>
      {stores.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name} ({o.regionName})
        </option>
      ))}
    </>
  );

  return (
    <FormDialog
      title={m.title}
      description={m.hint}
      busy={busy}
      error={error}
      submitLabel={m.save}
      onClose={onClose}
      onSubmit={() => void save()}
      wide
    >
      <Segmented<'DELIVERY' | 'TRANSFER'>
        label={m.kind}
        value={kind}
        onChange={setKind}
        options={[
          { value: 'DELIVERY', label: m.delivery },
          { value: 'TRANSFER', label: m.transfer },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {kind === 'TRANSFER' ? (
          <Field label={m.from}>
            <NativeSelect value={from} onChange={(e) => setFrom(e.target.value)}>
              {storeOptions}
            </NativeSelect>
          </Field>
        ) : null}
        <Field label={kind === 'TRANSFER' ? m.to : m.toDelivery}>
          <NativeSelect value={to} onChange={(e) => setTo(e.target.value)}>
            {storeOptions}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-2">
        {lines.map((line) => (
          <div key={line.id} className="grid items-end gap-2 sm:grid-cols-[1fr_7rem_auto]">
            <Field label={m.product}>
              <NativeSelect
                value={line.productId}
                onChange={(e) => setLine(line.id, { productId: e.target.value })}
              >
                <option value="">{t.common.choose}</option>
                {list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={m.qty}>
              <Input
                type="number"
                inputMode="numeric"
                className="num"
                min={1}
                value={line.qty}
                onChange={(e) => setLine(line.id, { qty: e.target.value })}
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={m.removeLine}
              disabled={lines.length === 1}
              onClick={() => setLines((all) => all.filter((l) => l.id !== line.id))}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          onClick={() =>
            setLines((all) => [...all, { id: newClientUuid(), productId: '', qty: '' }])
          }
        >
          <Plus aria-hidden="true" />
          {m.addLine}
        </Button>
      </div>
      <Field label={m.note}>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder={m.notePlaceholder}
        />
      </Field>
    </FormDialog>
  );
}
