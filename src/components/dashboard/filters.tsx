'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  addDays,
  type BusinessDate,
  businessDateOf,
  firstDayOf,
  yearMonthOf,
} from '@/domain/dates';
import { apiAll } from '@/lib/api-client';
import type { OutletDto, UserDto } from '@/lib/api-schemas';
import { id as t } from '@/lib/i18n/id';
import { useAsync } from '@/lib/use-async';

export type Preset = 'today' | 'd7' | 'd30' | 'month' | 'custom';

export type Filters = {
  from: string;
  to: string;
  outletId: string | undefined;
  userId: string | undefined;
};

function rangeOf(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const today = businessDateOf(new Date());
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'd7') return { from: addDays(today, -6), to: today };
  if (preset === 'd30') return { from: addDays(today, -29), to: today };
  return { from: firstDayOf(yearMonthOf(new Date())), to: today };
}

/** Period, outlet and BA, shared by the dashboard, analytics and the sales browser. */
export function useFilters(initial: Exclude<Preset, 'custom'> = 'd7') {
  const [preset, setPreset] = useState<Preset>(initial);
  const [range, setRange] = useState(() => rangeOf(initial));
  const [outletId, setOutletId] = useState('');
  const [userId, setUserId] = useState('');

  const filters: Filters = useMemo(
    () => ({
      from: range.from,
      to: range.to,
      outletId: outletId || undefined,
      userId: userId || undefined,
    }),
    [range, outletId, userId],
  );
  return { filters, preset, setPreset, setRange, range, outletId, setOutletId, userId, setUserId };
}

export type FilterState = ReturnType<typeof useFilters>;

export function FilterBar({ state, withUser = true }: { state: FilterState; withUser?: boolean }) {
  const outlets = useAsync(() => apiAll<OutletDto>('/outlets'), []);
  const users = useAsync(() => apiAll<UserDto>('/users'), []);
  const bas = (users.data ?? []).filter((u) => u.role === 'sales' && u.isActive);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1">
        <Label htmlFor="flt-period">{t.dash.periodLabel}</Label>
        <NativeSelect
          id="flt-period"
          value={state.preset}
          onChange={(event) => {
            const preset = event.target.value as Preset;
            state.setPreset(preset);
            if (preset !== 'custom') state.setRange(rangeOf(preset));
          }}
          className="w-44"
        >
          <option value="today">{t.dash.period.today}</option>
          <option value="d7">{t.dash.period.d7}</option>
          <option value="d30">{t.dash.period.d30}</option>
          <option value="month">{t.dash.period.month}</option>
          <option value="custom">{t.dash.period.custom}</option>
        </NativeSelect>
      </div>
      {state.preset === 'custom' && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="flt-from">{t.dash.from}</Label>
            <Input
              id="flt-from"
              type="date"
              value={state.range.from}
              max={state.range.to}
              onChange={(event) =>
                event.target.value && state.setRange({ ...state.range, from: event.target.value })
              }
              className="w-44"
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="flt-to">{t.dash.to}</Label>
            <Input
              id="flt-to"
              type="date"
              value={state.range.to}
              min={state.range.from}
              onChange={(event) =>
                event.target.value && state.setRange({ ...state.range, to: event.target.value })
              }
              className="w-44"
            />
          </div>
        </>
      )}
      <div className="grid gap-1">
        <Label htmlFor="flt-outlet">{t.dash.outletLabel}</Label>
        <NativeSelect
          id="flt-outlet"
          value={state.outletId}
          onChange={(event) => state.setOutletId(event.target.value)}
          className="w-56"
        >
          <option value="">{t.dash.allOutlets}</option>
          {(outlets.data ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {withUser && (
        <div className="grid gap-1">
          <Label htmlFor="flt-ba">{t.dash.baLabel}</Label>
          <NativeSelect
            id="flt-ba"
            value={state.userId}
            onChange={(event) => state.setUserId(event.target.value)}
            className="w-56"
          >
            <option value="">{t.dash.allBas}</option>
            {bas.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
    </div>
  );
}

export const asBusinessDate = (value: string) => value as BusinessDate;
