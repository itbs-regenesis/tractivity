/**
 * The outbox: things the DA did that have not reached the server yet (opening the day, a sale,
 * closing the day). Every item has a client id, and the server treats a repeat of the same id as
 * the same request, so sending twice can never create two sales.
 *
 * The logic here is independent of the browser: `flushOutbox` takes the storage and the sender as
 * arguments, which is how the tests drive it.
 */
import { ApiError } from '../api-client';

export type OpenPayload = {
  clientUuid: string;
  outletId: string;
  /** Pagi, Middle or Siang. Absent on requests queued before the shift choice existed. */
  workShift?: 'PAGI' | 'MIDDLE' | 'SIANG';
  clientTime: string;
  counts: Array<{ productId: string; qty: number }>;
};
/** What the DA asked about the customer: the name and number, or that they declined. */
export type CustomerPayload = { declined: true } | { name: string; phone: string };
export type SalePayload = {
  clientUuid: string;
  clientTime: string;
  /** Absent on requests queued before the customer step existed. */
  customer?: CustomerPayload;
  items: Array<{ productId: string; qty: number }>;
};
export type TrafficPayload = {
  clientUuid: string;
  clientTime: string;
  visitors: number;
  approached: number;
  browsing: number;
  storeUriageTransactions: number | null;
  note?: string;
  /** How long a product has been out of stock, in the DA's words. */
  stockOutNote?: string;
  /** What competitors are doing: promo, gift with purchase and so on, in the DA's words. */
  competitorActivity?: string;
  competitorTags?: string[];
};
export type ClosePayload = {
  /** The real id when the work day is known to the server, else the id of the pending open. */
  shiftId: string | null;
  openUuid: string | null;
  clientUuid: string;
  clientTime: string;
  counts: Array<{ productId: string; qty: number }>;
};

type Base = {
  id: string;
  createdAt: string;
  /** Whose item it is. A tablet shared by two DA never sends one DA's data as the other's. */
  userId: string;
  status: 'pending' | 'failed';
  error?: string;
};

export type OutboxItem =
  | (Base & { kind: 'open'; payload: OpenPayload })
  | (Base & { kind: 'sale'; payload: SalePayload })
  | (Base & { kind: 'traffic'; payload: TrafficPayload })
  | (Base & { kind: 'close'; payload: ClosePayload });

export type OutboxStorage = {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  remove(id: string): Promise<void>;
  /** Remembers which server work day an open request became, for the close that follows it. */
  rememberShift(openUuid: string, shiftId: string): Promise<void>;
  recallShift(openUuid: string): Promise<string | null>;
};

export type Sender = (
  item: OutboxItem,
  shiftId: string | null,
) => Promise<{ shiftId?: string; saleId?: string }>;

const KIND_ORDER = { open: 0, sale: 1, traffic: 1, close: 2 } as const;

/** Oldest first; at the same moment an open goes before sales and a close goes last. */
export function inSendOrder(items: readonly OutboxItem[]): OutboxItem[] {
  return [...items].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
}

/** A failure that will not fix itself by waiting: the server understood and said no. */
export function isPermanent(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 0 || error.status >= 500) return false;
  return !(error.status === 408 || error.status === 429 || error.status === 401);
}

export type FlushResult = {
  sent: number;
  failed: number;
  waiting: number;
  stoppedBy: 'network' | 'auth' | null;
};

/**
 * Sends the pending items in order. Stops at the first problem that waiting could cure (no signal,
 * server busy, signed out); marks an item failed when the server refused it for good, and goes on
 * with the rest.
 */
export async function flushOutbox(
  storage: OutboxStorage,
  send: Sender,
  describe: (error: unknown) => string,
): Promise<FlushResult> {
  const result: FlushResult = { sent: 0, failed: 0, waiting: 0, stoppedBy: null };
  const items = inSendOrder(await storage.all());

  for (const item of items) {
    if (item.status === 'failed') continue;
    let shiftId: string | null = null;
    if (item.kind === 'close') {
      shiftId =
        item.payload.shiftId ??
        (item.payload.openUuid ? await storage.recallShift(item.payload.openUuid) : null);
      if (!shiftId) {
        // the open this close belongs to has not been sent yet: wait, keep the order
        result.waiting += 1;
        continue;
      }
    }
    try {
      const reply = await send(item, shiftId);
      if (item.kind === 'open' && reply.shiftId)
        await storage.rememberShift(item.payload.clientUuid, reply.shiftId);
      await storage.remove(item.id);
      result.sent += 1;
    } catch (error) {
      if (isPermanent(error)) {
        await storage.put({ ...item, status: 'failed', error: describe(error) });
        result.failed += 1;
        continue;
      }
      result.stoppedBy = error instanceof ApiError && error.status === 401 ? 'auth' : 'network';
      result.waiting +=
        items.filter((i) => i.status === 'pending').length - result.sent - result.failed;
      return result;
    }
  }
  return result;
}

/**
 * What is queued on a device belongs to the person who recorded it. After a sign in, only the
 * items of that person are sent; the rest wait for their owner and are never sent under another
 * account (R3.4). The split is the whole rule, kept pure so it can be tested.
 */
export function splitByOwner(
  items: readonly OutboxItem[],
  userId: string,
): { mine: OutboxItem[]; foreign: OutboxItem[] } {
  return {
    mine: items.filter((item) => item.userId === userId),
    foreign: items.filter((item) => item.userId !== userId),
  };
}
