'use client';

import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { PERIOD_PRESETS, type PeriodPreset } from '@/domain/period';
import { api } from '@/lib/api-client';
import type { OutletDto, RegionDto, UserDto } from '@/lib/api-schemas';
import { formatBusinessDate } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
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

type Props = {
  filters: Filters;
  onChange: (
    patch: Partial<Record<'p' | 'from' | 'to' | 'region' | 'outlet' | 'ba', string>>,
  ) => void;
  /** Which of the selectors to show. The period is always shown. */
  show?: { region?: boolean; outlet?: boolean; ba?: boolean };
  presets?: readonly PeriodPreset[];
};

/** The global filter row: period, region, outlet, BA. Always visible at the top of a dashboard page. */
export function FilterBar({
  filters,
  onChange,
  show = { region: true, outlet: true, ba: true },
  presets = PERIOD_PRESETS,
}: Props) {
  const fromId = useId();
  const toId = useId();
  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const outlets = useAsync(
    () =>
      api<{ items: OutletDto[] }>('GET', '/outlets', {
        query: { limit: 100, ...(filters.regionId && { regionId: filters.regionId }) },
      }),
    [filters.regionId],
  );
  const bas = useAsync(
    () =>
      api<{ items: UserDto[] }>('GET', '/users', {
        query: { limit: 100, role: 'BA', ...(filters.regionId && { regionId: filters.regionId }) },
      }),
    [filters.regionId],
  );

  const customInvalid = filters.preset === 'custom' && filters.from > filters.to;
  return (
    <section
      aria-label={t.dash.filters.label}
      className="sticky top-0 z-20 -mx-4 grid gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8"
    >
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">{t.dash.filters.period}</legend>
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={filters.preset === preset}
            onClick={() =>
              onChange({
                p: preset,
                ...(preset !== 'custom' && { from: '', to: '' }),
                ...(preset === 'custom' && { from: filters.from, to: filters.to }),
              })
            }
            className={cn(
              'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150',
              filters.preset === preset
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-card hover:bg-accent',
            )}
          >
            {PRESET_LABEL[preset]}
          </button>
        ))}
        <span className="num text-sm text-muted-foreground">
          {formatBusinessDate(filters.from, 'short')} - {formatBusinessDate(filters.to, 'short')}
        </span>
      </fieldset>

      {filters.preset === 'custom' ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <label htmlFor={fromId} className="text-xs font-medium text-muted-foreground">
              {t.dash.filters.from}
            </label>
            <Input
              id={fromId}
              type="date"
              value={filters.from}
              onChange={(e) => onChange({ p: 'custom', from: e.target.value, to: filters.to })}
              className="w-44"
            />
          </div>
          <div className="grid gap-1">
            <label htmlFor={toId} className="text-xs font-medium text-muted-foreground">
              {t.dash.filters.to}
            </label>
            <Input
              id={toId}
              type="date"
              value={filters.to}
              onChange={(e) => onChange({ p: 'custom', from: filters.from, to: e.target.value })}
              className="w-44"
            />
          </div>
          {customInvalid ? (
            <p role="alert" className="text-sm text-danger">
              {t.dash.filters.invalidRange}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3">
        {show.region ? (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.filters.region}
            <NativeSelect
              value={filters.regionId}
              onChange={(e) => onChange({ region: e.target.value, outlet: '', ba: '' })}
            >
              <option value="">{t.dash.filters.allRegions}</option>
              {regions.status === 'ready' &&
                regions.data.items.map((r) => (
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
              {outlets.status === 'ready' &&
                outlets.data.items.map((o) => (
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
              {bas.status === 'ready' &&
                bas.data.items.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
            </NativeSelect>
          </label>
        ) : null}
      </div>
    </section>
  );
}
