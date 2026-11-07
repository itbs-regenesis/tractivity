'use client';

import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { PERIOD_PRESETS, type PeriodPreset } from '@/domain/period';
import { api } from '@/lib/api-client';
import type { OutletDto, RegionDto, UserDto } from '@/lib/api-schemas';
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

/**
 * The filters of a dashboard page, in the page itself (D96). They are not a floating window and
 * they do not follow the scroll: the bar sits where it is in the page and scrolls away with it.
 * On a wide screen every field is shown at once; on a phone one "Filter" button opens and closes
 * the same fields in place (a disclosure that pushes the page down, never an overlay). A change
 * applies at once. The state lives in the address (use-filters), so a view can be shared and
 * survives a reload.
 */
export function FilterBar({
  filters,
  onChange,
  show = { region: true, outlet: true, ba: true },
  presets = PERIOD_PRESETS,
  defaultPreset = 'month',
}: Props) {
  const panelId = useId();
  const fromId = useId();
  const toId = useId();
  const [open, setOpen] = useState(false);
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
  const inRegion = <T extends { regionId: string | null }>(items: T[]): T[] =>
    filters.regionId ? items.filter((item) => item.regionId === filters.regionId) : items;

  const activeCount =
    (filters.preset !== defaultPreset ? 1 : 0) +
    (show.region && filters.regionId ? 1 : 0) +
    (show.outlet && filters.outletId ? 1 : 0) +
    (show.ba && filters.baId ? 1 : 0);
  const customInvalid = filters.preset === 'custom' && filters.from > filters.to;

  const reset = () =>
    onChange({ p: defaultPreset, from: '', to: '', region: '', outlet: '', ba: '' });

  return (
    <section aria-label={t.dash.filters.label} className="grid gap-3">
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium"
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {t.dash.filters.open}
          {activeCount > 0 ? (
            <Badge className="num min-w-6 justify-center px-1.5" aria-hidden="true">
              {activeCount}
            </Badge>
          ) : null}
          <span className="sr-only">
            {activeCount > 0 ? `${activeCount} ${t.dash.filters.activeSuffix}` : ''}
          </span>
          <ChevronDown
            className={cn('size-4 transition-transform duration-200', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {PRESET_LABEL[filters.preset]}
        </p>
      </div>

      <div
        id={panelId}
        className={cn(
          'grid gap-3 lg:grid lg:grid-cols-[auto_1fr] lg:items-end lg:gap-x-4',
          open ? 'grid' : 'hidden lg:grid',
        )}
      >
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-xs font-medium text-muted-foreground">
            {t.dash.filters.period}
          </legend>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={filters.preset === preset}
                onClick={() =>
                  onChange({
                    p: preset,
                    from: preset === 'custom' ? filters.from : '',
                    to: preset === 'custom' ? filters.to : '',
                  })
                }
                className={cn(
                  'min-h-11 rounded-full border px-4 text-sm font-medium',
                  filters.preset === preset
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input bg-card hover:bg-secondary',
                )}
              >
                {PRESET_LABEL[preset]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] lg:items-end">
          {filters.preset === 'custom' ? (
            <>
              <label
                htmlFor={fromId}
                className="grid gap-1 text-xs font-medium text-muted-foreground"
              >
                {t.dash.filters.from}
                <Input
                  id={fromId}
                  type="date"
                  value={filters.from}
                  onChange={(e) => {
                    if (e.target.value && e.target.value <= filters.to) {
                      onChange({ p: 'custom', from: e.target.value, to: filters.to });
                    }
                  }}
                />
              </label>
              <label
                htmlFor={toId}
                className="grid gap-1 text-xs font-medium text-muted-foreground"
              >
                {t.dash.filters.to}
                <Input
                  id={toId}
                  type="date"
                  value={filters.to}
                  onChange={(e) => {
                    if (e.target.value && e.target.value >= filters.from) {
                      onChange({ p: 'custom', from: filters.from, to: e.target.value });
                    }
                  }}
                />
              </label>
            </>
          ) : null}
          {show.region ? (
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              {t.dash.filters.region}
              <NativeSelect
                value={filters.regionId}
                onChange={(e) => onChange({ region: e.target.value, outlet: '', ba: '' })}
              >
                <option value="">{t.dash.filters.allRegions}</option>
                {regionList.map((r) => (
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
                value={filters.outletId}
                onChange={(e) => onChange({ outlet: e.target.value })}
              >
                <option value="">{t.dash.filters.allOutlets}</option>
                {inRegion(outletList).map((o) => (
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
              <NativeSelect value={filters.baId} onChange={(e) => onChange({ ba: e.target.value })}>
                <option value="">{t.dash.filters.allBas}</option>
                {inRegion(baList).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : null}
        </div>

        {activeCount > 0 ? (
          <button
            type="button"
            onClick={reset}
            className="min-h-11 justify-self-start text-sm font-medium text-primary-text underline-offset-4 hover:underline lg:col-span-2"
          >
            {t.dash.filters.reset}
          </button>
        ) : null}
        {customInvalid ? (
          <p role="alert" className="text-sm text-danger lg:col-span-2">
            {t.dash.filters.invalidRange}
          </p>
        ) : null}
      </div>
    </section>
  );
}
