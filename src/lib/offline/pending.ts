import type { ShiftDto, TodayDto } from '../api-schemas-work';
import type { OutboxItem } from './outbox';

export type LocalToday = TodayDto & {
  /** True when what is shown includes things that are saved on this device but not yet sent. */
  hasPending: boolean;
  pendingSales: number;
  /** The id of the open request when the work day exists only on this device. */
  localOpenUuid: string | null;
};

export const LOCAL_PREFIX = 'local:';
export const isLocalShift = (shift: ShiftDto | null): boolean =>
  shift?.id.startsWith(LOCAL_PREFIX) ?? false;

/**
 * What the DA should see: the server's answer with everything still waiting in the outbox laid on
 * top. An open that has not been sent shows as an open work day, pending sales add to the totals,
 * and a pending close shows the day as closed. Failed items are not counted.
 */
export function applyPending(today: TodayDto, items: readonly OutboxItem[]): LocalToday {
  const live = items.filter((i) => i.status === 'pending');
  let shift = today.shift;
  let units = today.units;
  let transactions = today.transactions;
  let localOpenUuid: string | null = null;
  let openingZero = today.openingZero ?? [];

  const open = live.find((i) => i.kind === 'open');
  if (!shift && open && open.kind === 'open') {
    const outlet = today.outlets.find((o) => o.id === open.payload.outletId);
    shift = {
      id: `${LOCAL_PREFIX}${open.payload.clientUuid}`,
      baId: '',
      baName: '',
      outletId: open.payload.outletId,
      outletName: outlet?.name ?? '',
      businessDate: today.businessDate,
      status: 'OPEN',
      openedAt: open.payload.clientTime,
      closedAt: null,
      workShift: open.payload.workShift ?? null,
    };
    localOpenUuid = open.payload.clientUuid;
    openingZero = open.payload.counts.filter((c) => c.qty === 0).map((c) => c.productId);
  }

  const sales = live.filter((i) => i.kind === 'sale');
  for (const sale of sales) {
    if (sale.kind !== 'sale') continue;
    transactions += 1;
    units += sale.payload.items.reduce((sum, line) => sum + line.qty, 0);
  }

  const close = live.find((i) => i.kind === 'close');
  if (close && shift && shift.status === 'OPEN') {
    shift = { ...shift, status: 'CLOSED', closedAt: close.payload.clientTime };
  }

  return {
    ...today,
    shift,
    openingZero,
    units,
    transactions,
    hasPending: live.length > 0,
    pendingSales: sales.length,
    localOpenUuid,
  };
}
