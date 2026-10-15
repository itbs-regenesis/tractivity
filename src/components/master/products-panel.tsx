'use client';

import { FileUp, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  Field,
  FORM_SHEET,
  ListShell,
  LoadMore,
  SearchBox,
  StatusBadge,
  TEXTAREA_CLASS,
} from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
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
import type { ImportResultDto, ProductDto } from '@/lib/api-schemas';
import { formatRupiah } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { usePagedList } from '@/lib/use-paged-list';

export function ProductsPanel() {
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const list = usePagedList<ProductDto>('/products', {
    q: search || undefined,
    active: active || undefined,
    limit: 50,
  });
  const [editing, setEditing] = useState<ProductDto | 'new' | null>(null);
  const [importing, setImporting] = useState(false);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox placeholder={t.master.products.searchPlaceholder} onSearch={setSearch} />
        <NativeSelect
          value={active}
          onChange={(e) => setActive(e.target.value)}
          aria-label={t.master.products.status}
          className="w-40"
        >
          <option value="">{t.master.products.status}</option>
          <option value="true">{t.master.active}</option>
          <option value="false">{t.master.inactive}</option>
        </NativeSelect>
        <Button type="button" variant="outline" onClick={() => setImporting(true)}>
          <FileUp aria-hidden="true" />
          {t.master.import.button}
        </Button>
        <Button type="button" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          {t.master.add}
        </Button>
      </div>

      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.items.length === 0}
        searching={Boolean(search || active)}
      >
        <ScrollRegion className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b bg-muted text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{t.master.products.sku}</th>
                <th className="px-4 py-3 font-medium">{t.master.products.name}</th>
                <th className="px-4 py-3 text-right font-medium">{t.master.products.price}</th>
                <th className="px-4 py-3 font-medium">{t.master.products.status}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-mono">{p.skuCode}</td>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{p.name}</span>
                    <span className="block text-muted-foreground">
                      {p.category}
                      {p.variantSize ? ` · ${p.variantSize}` : ''}
                      {p.barcode ? ` · ${p.barcode}` : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(p.basePrice)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge active={p.isActive} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(p)}>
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
            <ProductForm
              key={editing === 'new' ? 'new' : editing.id}
              product={editing === 'new' ? null : editing}
              onSaved={() => {
                setEditing(null);
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={importing} onOpenChange={setImporting}>
        <SheetContent className={FORM_SHEET}>
          {importing && (
            <ImportForm
              onImported={() => {
                list.reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ProductForm({ product, onSaved }: { product: ProductDto | null; onSaved: () => void }) {
  const [skuCode, setSkuCode] = useState(product?.skuCode ?? '');
  const [name, setName] = useState(product?.name ?? '');
  const [category, setCategory] = useState(product?.category ?? '');
  const [variantSize, setVariantSize] = useState(product?.variantSize ?? '');
  const [barcode, setBarcode] = useState(product?.barcode ?? '');
  const [price, setPrice] = useState(product ? String(product.basePrice) : '');
  const [sortOrder, setSortOrder] = useState(product ? String(product.sortOrder) : '0');
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!/^\d{1,9}$/.test(price)) {
      setError(t.master.import.codes.bad_price);
      return;
    }
    setBusy(true);
    try {
      const fields = {
        name,
        category,
        variantSize: variantSize.trim() || null,
        barcode: barcode.trim() || null,
        basePrice: Number(price),
        sortOrder: Number(sortOrder) || 0,
        isActive,
      };
      if (product) await api('PATCH', `/products/${product.id}`, { body: fields });
      else await api('POST', '/products', { body: { skuCode, ...fields } });
      onSaved();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-4 px-4 pb-6">
      <SheetHeader className="px-0">
        <SheetTitle>
          {product ? t.master.products.editTitle : t.master.products.newTitle}
        </SheetTitle>
        <SheetDescription>{product ? t.master.products.skuLocked : ''}</SheetDescription>
      </SheetHeader>
      <Field label={t.master.products.sku}>
        {(p) => (
          <Input
            {...p}
            value={skuCode}
            onChange={(e) => setSkuCode(e.target.value)}
            disabled={product !== null}
            required
            autoCapitalize="characters"
          />
        )}
      </Field>
      <Field label={t.master.products.name}>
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
      <Field label={t.master.products.category}>
        {(p) => (
          <Input
            {...p}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            required
            maxLength={60}
          />
        )}
      </Field>
      <Field label={t.master.products.size}>
        {(p) => (
          <Input
            {...p}
            value={variantSize}
            onChange={(e) => setVariantSize(e.target.value)}
            maxLength={30}
          />
        )}
      </Field>
      <Field label={t.master.products.barcode}>
        {(p) => (
          <Input
            {...p}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            inputMode="numeric"
            pattern="\d{8,14}"
          />
        )}
      </Field>
      <Field label={`${t.master.products.price} (Rp)`}>
        {(p) => (
          <Input
            {...p}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="numeric"
            required
          />
        )}
      </Field>
      <Field label={t.master.products.sortOrder}>
        {(p) => (
          <Input
            {...p}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            inputMode="numeric"
          />
        )}
      </Field>
      <div className="flex items-center justify-between rounded-lg border px-4 py-3">
        <span id="product-active-label" className="font-medium">
          {t.master.active}
        </span>
        <Switch
          checked={isActive}
          onCheckedChange={setIsActive}
          aria-labelledby="product-active-label"
        />
      </div>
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

function ImportForm({ onImported }: { onImported: () => void }) {
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [checkedCsv, setCheckedCsv] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'apply' | null>(null);

  async function run(dryRun: boolean) {
    setBusy(dryRun ? 'check' : 'apply');
    setError(null);
    try {
      const response = await api<ImportResultDto>('POST', '/products/import', {
        body: { csv, dryRun },
      });
      setResult(response);
      setCheckedCsv(dryRun && response.ok ? csv : null);
      if (!dryRun && response.ok) onImported();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(null);
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setCsv(await file.text());
    setResult(null);
    setCheckedCsv(null);
  }

  const canApply =
    checkedCsv !== null && checkedCsv === csv && result?.ok === true && result.dryRun;

  return (
    <div className="grid content-start gap-4 px-4 pb-6">
      <SheetHeader className="px-0">
        <SheetTitle>{t.master.import.title}</SheetTitle>
        <SheetDescription>{t.master.import.hint}</SheetDescription>
      </SheetHeader>
      <Field label={t.master.import.chooseFile}>
        {(p) => (
          <Input
            {...p}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => chooseFile(e.target.files?.[0])}
            className="h-auto py-2"
          />
        )}
      </Field>
      <Field label={t.master.import.pasteLabel}>
        {(p) => (
          <textarea
            {...p}
            className={TEXTAREA_CLASS}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setResult(null);
              setCheckedCsv(null);
            }}
            spellCheck={false}
          />
        )}
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={!csv.trim() || busy !== null}
          onClick={() => run(true)}
        >
          {busy === 'check' ? t.master.import.checking : t.master.import.check}
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={!canApply || busy !== null}
          onClick={() => run(false)}
        >
          {busy === 'apply' ? t.master.import.importing : t.master.import.apply}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {result && <ImportResult result={result} />}
    </div>
  );
}

function ImportResult({ result }: { result: ImportResultDto }) {
  const codes = t.master.import.codes as Record<string, string>;
  const title = !result.ok
    ? t.master.import.resultFailed
    : result.dryRun
      ? t.master.import.resultCheckedOk
      : t.master.import.resultImportedOk;
  return (
    <section aria-live="polite" className="grid gap-3 rounded-xl border bg-card p-4">
      <p className={result.ok ? 'font-semibold text-success' : 'font-semibold text-danger'}>
        {title}
      </p>
      {result.ok && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {(
            [
              [t.master.import.created, result.created],
              [t.master.import.updated, result.updated],
              [t.master.import.unchanged, result.unchanged],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted px-2 py-3">
              <dd className="text-2xl font-bold tabular-nums">{value}</dd>
              <dt className="text-xs text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
      )}
      {result.issues.length > 0 && (
        <ScrollRegion className="overflow-x-auto">
          <p className="mb-2 text-sm font-medium">{t.master.import.issues}</p>
          <table className="w-full min-w-[22rem] text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">{t.master.import.line}</th>
                <th className="py-1 pr-3 font-medium">{t.master.import.field}</th>
                <th className="py-1 font-medium">{t.master.import.problem}</th>
              </tr>
            </thead>
            <tbody>
              {result.issues.slice(0, 200).map((issue) => (
                <tr
                  key={`${issue.line}-${issue.field}-${issue.code}`}
                  className="border-t align-top"
                >
                  <td className="py-1 pr-3 tabular-nums">{issue.line}</td>
                  <td className="py-1 pr-3 font-mono">{issue.field || '-'}</td>
                  <td className="py-1">
                    {codes[issue.code] ?? issue.code}
                    {issue.value ? (
                      <span className="text-muted-foreground"> ({issue.value})</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </section>
  );
}
