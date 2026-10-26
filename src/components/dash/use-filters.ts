'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import type { BusinessDate } from '@/domain/dates';
import { isPreset, type PeriodPreset, rangeFor } from '@/domain/period';

export type Filters = {
  preset: PeriodPreset;
  from: BusinessDate;
  to: BusinessDate;
  regionId: string;
  outletId: string;
  baId: string;
};

/** The query the analytics endpoints take. Empty filters are left out. */
export function filterQuery(f: Filters): Record<string, string> {
  return {
    from: f.from,
    to: f.to,
    ...(f.regionId && { regionId: f.regionId }),
    ...(f.outletId && { outletId: f.outletId }),
    ...(f.baId && { baId: f.baId }),
  };
}

/**
 * The dashboard filters live in the address, so a view can be bookmarked, shared and survives a
 * reload. `today` comes from the server, so a wrong tablet clock cannot shift the presets.
 */
export function useFilters(today: BusinessDate, defaultPreset: PeriodPreset = 'month') {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const requested = params.get('p');
  const preset: PeriodPreset = isPreset(requested) ? requested : defaultPreset;
  const range = rangeFor(preset, today, { from: params.get('from'), to: params.get('to') });
  const filters: Filters = useMemo(
    () => ({
      preset,
      from: range.from,
      to: range.to,
      regionId: params.get('region') ?? '',
      outletId: params.get('outlet') ?? '',
      baId: params.get('ba') ?? '',
    }),
    [preset, range.from, range.to, params],
  );

  const update = useCallback(
    (patch: Partial<Record<'p' | 'from' | 'to' | 'region' | 'outlet' | 'ba', string>>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  return { filters, update };
}
