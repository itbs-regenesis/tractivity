import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/api-client';
import {
  flushOutbox,
  inSendOrder,
  type OutboxItem,
  type OutboxStorage,
  type Sender,
  splitByOwner,
} from '../../src/lib/offline/outbox';

const sale = (id: string, userId: string, createdAt: string): OutboxItem => ({
  id,
  userId,
  createdAt,
  status: 'pending',
  kind: 'sale',
  payload: {
    clientUuid: id,
    clientTime: createdAt,
    customer: { declined: true },
    items: [{ productId: 'p1', qty: 1 }],
  },
});
const open = (id: string, userId: string, createdAt: string): OutboxItem => ({
  id,
  userId,
  createdAt,
  status: 'pending',
  kind: 'open',
  payload: { clientUuid: id, outletId: 'o1', clientTime: createdAt, counts: [] },
});
const close = (id: string, userId: string, createdAt: string, openUuid: string): OutboxItem => ({
  id,
  userId,
  createdAt,
  status: 'pending',
  kind: 'close',
  payload: { shiftId: null, openUuid, clientUuid: id, clientTime: createdAt, counts: [] },
});

/** An in memory device store that, like the real one, serves only the items of one person. */
function deviceFor(userId: string, all: OutboxItem[]) {
  const store = new Map(all.map((i) => [i.id, i]));
  const shifts = new Map<string, string>();
  const storage: OutboxStorage = {
    all: async () => splitByOwner([...store.values()], userId).mine,
    put: async (item) => {
      store.set(item.id, item);
    },
    remove: async (id) => {
      store.delete(id);
    },
    rememberShift: async (openUuid, shiftId) => {
      shifts.set(openUuid, shiftId);
    },
    recallShift: async (openUuid) => shifts.get(openUuid) ?? null,
  };
  return { storage, store };
}
const words = () => 'x';

describe('send order', () => {
  it('sends oldest first, an open before sales and a close last', () => {
    const items = [
      close('c', 'u', '2027-01-01T05:00:00.000Z', 'o'),
      sale('s2', 'u', '2027-01-01T04:00:00.000Z'),
      sale('s1', 'u', '2027-01-01T03:30:00.000Z'),
      open('o', 'u', '2027-01-01T03:00:00.000Z'),
    ];
    expect(inSendOrder(items).map((i) => i.id)).toEqual(['o', 's1', 's2', 'c']);
  });
});

describe('whose items are sent', () => {
  it('splits what is on a device into the items of this person and the rest', () => {
    const items = [
      sale('a1', 'ana', '2027-01-01T03:00:00.000Z'),
      sale('b1', 'budi', '2027-01-01T03:10:00.000Z'),
      sale('a2', 'ana', '2027-01-01T03:20:00.000Z'),
    ];
    const split = splitByOwner(items, 'ana');
    expect(split.mine.map((i) => i.id)).toEqual(['a1', 'a2']);
    expect(split.foreign.map((i) => i.id)).toEqual(['b1']);
  });

  it('a second person who signs in on the tablet never sends the first person items', async () => {
    const queued = [
      sale('a1', 'ana', '2027-01-01T03:00:00.000Z'),
      sale('a2', 'ana', '2027-01-01T03:05:00.000Z'),
    ];
    const sentBy: string[] = [];
    const sender: Sender = async (item) => {
      sentBy.push(item.id);
      return {};
    };

    // budi signs in: nothing of ana is sent, nothing of ana is lost
    const budi = deviceFor('budi', queued);
    const forBudi = await flushOutbox(budi.storage, sender, words);
    expect(forBudi).toMatchObject({ sent: 0, failed: 0, waiting: 0 });
    expect(sentBy).toEqual([]);
    expect([...budi.store.keys()].sort()).toEqual(['a1', 'a2']);

    // ana signs in again: her items go, in order, under her account
    const ana = deviceFor('ana', [...budi.store.values()]);
    const forAna = await flushOutbox(ana.storage, sender, words);
    expect(forAna.sent).toBe(2);
    expect(sentBy).toEqual(['a1', 'a2']);
    expect(ana.store.size).toBe(0);
  });
});

describe('what happens when sending does not work', () => {
  it('stops at no signal and keeps everything waiting, in order', async () => {
    const device = deviceFor('ana', [
      sale('s1', 'ana', '2027-01-01T03:00:00.000Z'),
      sale('s2', 'ana', '2027-01-01T03:05:00.000Z'),
    ]);
    const sender: Sender = async () => {
      throw new ApiError(0, 'NETWORK', '', {});
    };
    const result = await flushOutbox(device.storage, sender, words);
    expect(result).toMatchObject({ sent: 0, stoppedBy: 'network' });
    expect(device.store.size).toBe(2);
    expect([...device.store.values()].every((i) => i.status === 'pending')).toBe(true);
  });

  it('stops when the session is over (401) and keeps everything, so the person signs in and it goes on', async () => {
    const device = deviceFor('ana', [sale('s1', 'ana', '2027-01-01T03:00:00.000Z')]);
    const sender: Sender = async () => {
      throw new ApiError(401, 'UNAUTHENTICATED', '', {});
    };
    const result = await flushOutbox(device.storage, sender, words);
    expect(result.stoppedBy).toBe('auth');
    expect(device.store.get('s1')?.status).toBe('pending');
  });

  it('keeps an item the server refused, marks it failed with the reason, and sends the rest', async () => {
    const device = deviceFor('ana', [
      sale('s1', 'ana', '2027-01-01T03:00:00.000Z'),
      sale('s2', 'ana', '2027-01-01T03:05:00.000Z'),
    ]);
    const sender: Sender = async (item) => {
      if (item.id === 's1') throw new ApiError(409, 'SHIFT_CLOSED', 'Hari kerja sudah ditutup', {});
      return {};
    };
    const result = await flushOutbox(device.storage, sender, (e) => (e as ApiError).message);
    expect(result).toMatchObject({ sent: 1, failed: 1, stoppedBy: null });
    // never dropped: the refused sale is still on the device, with the reason
    expect(device.store.get('s1')).toMatchObject({
      status: 'failed',
      error: 'Hari kerja sudah ditutup',
    });
    expect(device.store.has('s2')).toBe(false);
  });

  it('sends a sale once even if the same flush is run twice (the client id is the key)', async () => {
    const device = deviceFor('ana', [sale('s1', 'ana', '2027-01-01T03:00:00.000Z')]);
    const received = new Set<string>();
    const sender: Sender = async (item) => {
      received.add(item.id);
      return {};
    };
    await flushOutbox(device.storage, sender, words);
    await flushOutbox(device.storage, sender, words);
    expect([...received]).toEqual(['s1']);
  });

  it('a close waits for the open it belongs to and is sent right after it', async () => {
    const device = deviceFor('ana', [
      open('o1', 'ana', '2027-01-01T03:00:00.000Z'),
      close('c1', 'ana', '2027-01-01T11:00:00.000Z', 'o1'),
    ]);
    const order: Array<[string, string | null]> = [];
    const sender: Sender = async (item, shiftId) => {
      order.push([item.id, shiftId]);
      return item.kind === 'open' ? { shiftId: 'shift-1' } : {};
    };
    const result = await flushOutbox(device.storage, sender, words);
    expect(result.sent).toBe(2);
    expect(order).toEqual([
      ['o1', null],
      ['c1', 'shift-1'],
    ]);
  });
});
