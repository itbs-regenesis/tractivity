'use client';

import { Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  Field,
  FORM_SHEET,
  ListShell,
  LoadMore,
  SearchBox,
  StatusBadge,
} from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { OutletDto } from '@/lib/api-schemas';
import { id as t } from '@/lib/i18n/id';
import { usePagedList } from '@/lib/use-paged-list';

export function OutletsPanel() {
  const [search, setSearch] = useState('');
  const list = usePagedList<OutletDto>('/outlets', {
    q: search || undefined,
    includeInactive: 'true',
    limit: 50,
  });
  const [editing, setEditing] = useState<OutletDto | 'new' | null>(null);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox placeholder={t.outlet.search} onSearch={setSearch} />
        <Button type="button" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          {t.master.add}
        </Button>
      </div>
      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.items.length === 0}
        searching={Boolean(search)}
      >
        <ScrollRegion className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="border-b bg-muted text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{t.master.outlets.code}</th>
                <th className="px-4 py-3 font-medium">{t.master.outlets.name}</th>
                <th className="px-4 py-3 font-medium">{t.master.outlets.stock}</th>
                <th className="px-4 py-3 font-medium">{t.master.products.status}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.items.map((o) => (
                <tr key={o.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-mono">{o.code}</td>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{o.name}</span>
                    <span className="block text-muted-foreground">{o.city}</span>
                  </td>
                  <td className="px-4 py-3">
                    {o.stockInitialized
                      ? t.master.outlets.stockDone
                      : t.master.outlets.stockPending}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge active={o.isActive} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(o)}>
                      {t.master.edit}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onClick={list.loadMore} />
      </ListShell>

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className={FORM_SHEET}>
          {editing !== null && (
            <OutletForm
              key={editing === 'new' ? 'new' : editing.id}
              outlet={editing === 'new' ? null : editing}
              onSaved={() => {
                setEditing(null);
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function OutletForm({ outlet, onSaved }: { outlet: OutletDto | null; onSaved: () => void }) {
  const [code, setCode] = useState(outlet?.code ?? '');
  const [name, setName] = useState(outlet?.name ?? '');
  const [city, setCity] = useState(outlet?.city ?? '');
  const [address, setAddress] = useState(outlet?.address ?? '');
  const [isActive, setIsActive] = useState(outlet?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (outlet) {
        await api('PATCH', `/outlets/${outlet.id}`, {
          body: { name, city, address: address.trim() || null, isActive },
        });
      } else {
        await api('POST', '/outlets', {
          body: { code, name, city, address: address.trim() || null },
        });
      }
      onSaved();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-4 px-4 pb-6">
      <SheetHeader className="px-0">
        <SheetTitle>{outlet ? t.master.outlets.editTitle : t.master.outlets.newTitle}</SheetTitle>
        <SheetDescription>
          {outlet ? t.master.outlets.codeLocked : t.master.outlets.codeHint}
        </SheetDescription>
      </SheetHeader>
      <Field label={t.master.outlets.code}>
        {(p) => (
          <Input
            {...p}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={outlet !== null}
            required
            autoCapitalize="characters"
            maxLength={20}
          />
        )}
      </Field>
      <Field label={t.master.outlets.name}>
        {(p) => (
          <Input
            {...p}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
          />
        )}
      </Field>
      <Field label={t.master.outlets.city}>
        {(p) => (
          <Input
            {...p}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            required
            maxLength={80}
          />
        )}
      </Field>
      <Field label={t.master.outlets.address}>
        {(p) => (
          <Input
            {...p}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            maxLength={300}
          />
        )}
      </Field>
      {outlet && (
        <div className="flex items-center justify-between rounded-lg border px-4 py-3">
          <span id="outlet-active-label" className="font-medium">
            {t.master.active}
          </span>
          <Switch
            checked={isActive}
            onCheckedChange={setIsActive}
            aria-labelledby="outlet-active-label"
          />
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t.master.saving : t.master.save}
      </Button>
    </form>
  );
}
