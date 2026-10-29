'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { PERIOD_PRESETS, type PeriodPreset } from '@/domain/period';
import { api } from '@/lib/api-client';
import type { OutletDto, RegionDto, UserDto } from '@/lib/api-schemas';
import { formatBusinessDate } from '@/lib/format';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { cn } from '@/lib/utils';
import type { Filters } from './use-filters';

const PRESET_LABEL: Record<PeriodPreset, string> = {
  today: t.dash.filters.today,
  '7d': t.dash.filters.sevenDays,
  month: t.dash.filters.thisMonth,
  lastmonth: t.dash.filters.lastMonth,
  custom: t.dash.filters.custom,
};

type Patch = Partial<Record<'p' | 'from' | 'to' | 'region' | 'outlet' | 'ba', string>>;
type Show = { region?: boolean; outlet?: boolean; ba?: boolean };

type Props = {
  filters: Filters;
  onChange: (patch: Patch) => void;
  /** Which of the selectors to show. The period is always shown. */
  show?: Show;
  presets?: readonly PeriodPreset[];
  /** The period the page starts with, so "Atur ulang" and the filter count know what is normal. */
  defaultPreset?: PeriodPreset;
};

/** True from the `lg` breakpoint: there a popover opens, below it a bottom sheet. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/** The fields inside the sheet or popover. They edit a draft; nothing changes until "Terapkan". */
function FilterFields({
  draft,
  setDraft,
  show,
  presets,
  regions,
  outlets,
  bas,
}: {
  draft: Filters;
  setDraft: (next: Filters) => void;
  show: Show;
  presets: readonly PeriodPreset[];
  regions: RegionDto[];
  outlets: OutletDto[];
  bas: UserDto[];
}) {
  const fromId = useId();
  const toId = useId();
  const inRegion = <T extends { regionId: string | null }>(items: T[]): T[] =>
    draft.regionId ? items.filter((item) => item.regionId === draft.regionId) : items;
  const customInvalid = draft.preset === 'custom' && draft.from > draft.to;

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">{t.dash.filters.period}</legend>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={draft.preset === preset}
              onClick={() => setDraft({ ...draft, preset })}
              className={cn(
                'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150',
                draft.preset === preset
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-card hover:bg-secondary',
              )}
            >
              {PRESET_LABEL[preset]}
            </button>
          ))}
        </div>
      </fieldset>

      {draft.preset === 'custom' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label htmlFor={fromId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.filters.from}
            <Input
              id={fromId}
              type="date"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value as Filters['from'] })}
            />
          </label>
          <label htmlFor={toId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.filters.to}
            <Input
              id={toId}
              type="date"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value as Filters['to'] })}
            />
          </label>
          {customInvalid ? (
            <p role="alert" className="text-sm text-danger sm:col-span-2">
              {t.dash.filters.invalidRange}
            </p>
          ) : null}
        </div>
      ) : null}

      {show.region ? (
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.filters.region}
          <NativeSelect
            value={draft.regionId}
            onChange={(e) =>
              setDraft({ ...draft, regionId: e.target.value, outletId: '', baId: '' })
            }
          >
            <option value="">{t.dash.filters.allRegions}</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      {show.outlet ? (
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.filters.outlet}
          <NativeSelect
            value={draft.outletId}
            onChange={(e) => setDraft({ ...draft, outletId: e.target.value })}
          >
            <option value="">{t.dash.filters.allOutlets}</option>
            {inRegion(outlets).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      {show.ba ? (
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.filters.ba}
          <NativeSelect
            value={draft.baId}
            onChange={(e) => setDraft({ ...draft, baId: e.target.value })}
          >
            <option value="">{t.dash.filters.allBas}</option>
            {inRegion(bas).map((b) => (
              <option key={b.id} value={b.id}>
                {b.fullName}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </div>
  );
}

/**
 * The filter row of a dashboard page: one line, 48 px tall. It shows what is filtered as chips
 * that scroll sideways and a "Filter" button with a badge for the number of filters in use.
 * Opening it shows the fields in a bottom sheet (phone and tablet) or a popover (desktop). The
 * state lives in the address (use-filters), so a view can be shared and survives a reload.
 */
export function FilterBar({
  filters,
  onChange,
  show = { region: true, outlet: true, ba: true },
  presets = PERIOD_PRESETS,
  defaultPreset = 'month',
}: Props) {
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Filters>(filters);
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const outlets = useAsync(
    () => api<{ items: OutletDto[] }>('GET', '/outlets', { query: { limit: 100 } }),
    [],
  );
  const bas = useAsync(
    () => api<{ items: UserDto[] }>('GET', '/users', { query: { limit: 100, role: 'BA' } }),
    [],
  );
  const regionList = regions.status === 'ready' ? regions.data.items : [];
  const outletList = outlets.status === 'ready' ? outlets.data.items : [];
  const baList = bas.status === 'ready' ? bas.data.items : [];

  // every time it opens it starts from what is applied now
  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  const nameOf = (list: Array<{ id: string; name?: string; fullName?: string }>, id: string) => {
    const found = list.find((item) => item.id === id);
    return found?.name ?? found?.fullName ?? '';
  };
  const chips = [
    {
      key: 'period',
      text:
        filters.preset === 'custom'
          ? `${formatBusinessDate(filters.from, 'short')} - ${formatBusinessDate(filters.to, 'short')}`
          : PRESET_LABEL[filters.preset],
    },
    ...(show.region
      ? [{ key: 'region', text: nameOf(regionList, filters.regionId) || t.dash.filters.allRegions }]
      : []),
    ...(show.outlet
      ? [{ key: 'outlet', text: nameOf(outletList, filters.outletId) || t.dash.filters.allOutlets }]
      : []),
    ...(show.ba
      ? [{ key: 'ba', text: nameOf(baList, filters.baId) || t.dash.filters.allBas }]
      : []),
  ];
  const activeCount =
    (filters.preset !== defaultPreset ? 1 : 0) +
    (show.region && filters.regionId ? 1 : 0) +
    (show.outlet && filters.outletId ? 1 : 0) +
    (show.ba && filters.baId ? 1 : 0);

  const apply = () => {
    const custom = draft.preset === 'custom';
    onChange({
      p: draft.preset,
      from: custom ? draft.from : '',
      to: custom ? draft.to : '',
      region: draft.regionId,
      outlet: draft.outletId,
      ba: draft.baId,
    });
    setOpen(false);
  };
  const reset = () => {
    onChange({ p: defaultPreset, from: '', to: '', region: '', outlet: '', ba: '' });
    setOpen(false);
  };
  const invalid = draft.preset === 'custom' && draft.from > draft.to;

  const fields = (
    <>
      <FilterFields
        draft={draft}
        setDraft={setDraft}
        show={show}
        presets={presets}
        regions={regionList}
        outlets={outletList}
        bas={baList}
      />
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={reset}>
          {t.dash.filters.reset}
        </Button>
        <Button type="button" onClick={apply} disabled={invalid}>
          {t.dash.filters.apply}
        </Button>
      </div>
    </>
  );

  const trigger = (
    <Button
      type="button"
      variant="outline"
      aria-label={
        activeCount > 0
          ? `${t.dash.filters.open}, ${activeCount} ${t.dash.filters.activeSuffix}`
          : t.dash.filters.open
      }
      className="min-h-11 shrink-0 gap-2"
    >
      <SlidersHorizontal className="size-4" aria-hidden="true" />
      {t.dash.filters.open}
      {activeCount > 0 ? (
        <Badge className="num min-w-6 justify-center px-1.5" aria-hidden="true">
          {activeCount}
        </Badge>
      ) : null}
    </Button>
  );

  return (
    <section
      aria-label={t.dash.filters.label}
      className="z-20 -mx-4 flex min-h-12 items-center gap-2 bg-background px-4 py-1.5 lg:-mx-8 lg:px-8 [@media(min-height:700px)]:sticky [@media(min-height:700px)]:top-[var(--sticky-top)]"
    >
      <ScrollRegion label={t.dash.filters.inUse} className="min-w-0 flex-1 py-0.5">
        <ul className="flex w-max items-center gap-2">
          {chips.map((chip) => (
            <li key={chip.key} className="shrink-0">
              <span className="inline-flex min-h-9 items-center rounded-full border border-input bg-card px-3.5 text-sm font-medium whitespace-nowrap">
                {chip.text}
              </span>
            </li>
          ))}
        </ul>
      </ScrollRegion>
      {wide ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent>{fields}</PopoverContent>
        </Popover>
      ) : (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{t.dash.filters.label}</SheetTitle>
              <SheetDescription className="sr-only">{t.dash.filters.label}</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">{fields}</div>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
