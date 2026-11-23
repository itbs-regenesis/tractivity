'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ShiftDto } from '@/lib/api-schemas-work';
import { id as t } from '@/lib/i18n/id';
import { CACHE, idbAll, idbDelete, idbGet, idbPut, OUTBOX } from '@/lib/offline/idb';
import {
  flushOutbox,
  type OutboxItem,
  type OutboxStorage,
  type Sender,
  splitByOwner,
} from '@/lib/offline/outbox';

type NewItem =
  | Omit<Extract<OutboxItem, { kind: 'open' }>, 'status' | 'createdAt' | 'userId'>
  | Omit<Extract<OutboxItem, { kind: 'sale' }>, 'status' | 'createdAt' | 'userId'>
  | Omit<Extract<OutboxItem, { kind: 'traffic' }>, 'status' | 'createdAt' | 'userId'>
  | Omit<Extract<OutboxItem, { kind: 'close' }>, 'status' | 'createdAt' | 'userId'>;

export type EnqueueOutcome =
  /** The server has it. */
  | { state: 'sent'; saleId?: string }
  /** Saved on this device, will be sent when there is a signal. */
  | { state: 'queued' }
  /** The server refused it. The message says why. */
  | { state: 'failed'; message: string };

type SyncValue = {
  userId: string;
  items: OutboxItem[];
  /** Items on this device that belong to another account: kept, never sent under this one. */
  foreign: number;
  online: boolean;
  flushing: boolean;
  /** Counts up after every send that reached the server, so screens know to reload. */
  sentCount: number;
  enqueue(item: NewItem): Promise<EnqueueOutcome>;
  flushNow(): Promise<void>;
  discard(id: string): Promise<void>;
  /** What is still waiting or refused, read from the device store (not from a stale render). */
  counts(): Promise<{ pending: number; failed: number }>;
  retry(id: string): Promise<void>;
};

const SyncContext = createContext<SyncValue | null>(null);

/** The sync state when there is one (DA screens), null on screens without a work queue. */
export function useOptionalSync(): SyncValue | null {
  return useContext(SyncContext);
}

export function useSync(): SyncValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSync must be used inside SyncProvider');
  return value;
}

const shiftKey = (openUuid: string) => `shift:${openUuid}`;

/** The outbox of one user: other users' items on the same device are left alone. */
const storageFor = (userId: string): OutboxStorage => ({
  all: async () => splitByOwner(await idbAll<OutboxItem>(OUTBOX), userId).mine,
  put: async (item) => {
    await idbPut(OUTBOX, item);
  },
  remove: (id) => idbDelete(OUTBOX, id),
  rememberShift: async (openUuid, shiftId) => {
    await idbPut(CACHE, { key: shiftKey(openUuid), shiftId });
  },
  recallShift: async (openUuid) =>
    (await idbGet<{ shiftId: string }>(CACHE, shiftKey(openUuid)))?.shiftId ?? null,
});

const sender: Sender = async (item, shiftId) => {
  switch (item.kind) {
    case 'open': {
      const shift = await api<ShiftDto>('POST', '/shifts/open', {
        body: item.payload,
        background: true,
      });
      return { shiftId: shift.id };
    }
    case 'sale': {
      const sale = await api<{ id: string }>('POST', '/sales', {
        body: item.payload,
        background: true,
      });
      return { saleId: sale.id };
    }
    case 'traffic':
      await api('POST', '/traffic', { body: item.payload, background: true });
      return {};
    case 'close':
      await api('POST', '/shifts/close', {
        body: { shiftId, clientTime: item.payload.clientTime, counts: item.payload.counts },
        background: true,
      });
      return {};
  }
};

/**
 * Keeps the outbox and sends it whenever there is a chance: on start, when the signal comes back,
 * when the app returns to the foreground, and every 15 seconds while something waits.
 */
export function SyncProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const storage = useMemo(() => storageFor(userId), [userId]);
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [foreign, setForeign] = useState(0);
  const [online, setOnline] = useState(true);
  const [flushing, setFlushing] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const { toast } = useToast();
  const hadPending = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const replies = useRef(new Map<string, { saleId?: string }>());
  const again = useRef(false);

  const reload = useCallback(async () => {
    const split = splitByOwner(await idbAll<OutboxItem>(OUTBOX), userId);
    setItems(split.mine);
    setForeign(split.foreign.length);
  }, [userId]);

  const flushNow = useCallback(async (): Promise<void> => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const job = (async () => {
      setFlushing(true);
      try {
        do {
          again.current = false;
          const result = await flushOutbox(
            storage,
            async (item, shiftId) => {
              const reply = await sender(item, shiftId);
              replies.current.set(item.id, reply);
              return reply;
            },
            describeError,
          );
          if (result.sent > 0) setSentCount((n) => n + result.sent);
          setOnline(result.stoppedBy !== 'network');
          await reload();
        } while (again.current);
      } finally {
        setFlushing(false);
        running.current = null;
      }
    })();
    running.current = job;
    return job;
  }, [reload, storage]);

  const enqueue = useCallback(
    async (item: NewItem): Promise<EnqueueOutcome> => {
      const full = {
        ...item,
        userId,
        status: 'pending',
        createdAt: new Date().toISOString(),
      } as OutboxItem;
      const stored = await idbPut(OUTBOX, full);
      // without IndexedDB the item can only be sent right now
      if (!stored) {
        try {
          await sender(full, full.kind === 'close' ? full.payload.shiftId : null);
          return { state: 'sent' };
        } catch (error) {
          return { state: 'failed', message: describeError(error) };
        }
      }
      setItems((current) => [...current, full]);
      await flushNow();
      const after = (await storage.all()).find((i) => i.id === item.id);
      if (!after) {
        const saleId = replies.current.get(item.id)?.saleId;
        replies.current.delete(item.id);
        return saleId ? { state: 'sent', saleId } : { state: 'sent' };
      }
      if (after.status === 'failed') return { state: 'failed', message: after.error ?? '' };
      return { state: 'queued' };
    },
    [flushNow, storage, userId],
  );

  const discard = useCallback(
    async (id: string) => {
      await storage.remove(id);
      await reload();
    },
    [reload, storage],
  );

  const counts = useCallback(async () => {
    const all = await storage.all();
    return {
      pending: all.filter((i) => i.status === 'pending').length,
      failed: all.filter((i) => i.status === 'failed').length,
    };
  }, [storage]);

  const retry = useCallback(
    async (id: string) => {
      const item = (await storage.all()).find((i) => i.id === id);
      if (item) await storage.put({ ...item, status: 'pending' } as OutboxItem);
      await flushNow();
    },
    [flushNow, storage],
  );

  useEffect(() => {
    setOnline(navigator.onLine);
    void reload().then(flushNow);
    const onOnline = () => {
      setOnline(true);
      toast({
        tone: 'success',
        title: t.confirm.connection.online,
        body: t.confirm.connection.onlineBody,
      });
      void flushNow();
    };
    const onOffline = () => {
      setOnline(false);
      toast({
        tone: 'info',
        title: t.confirm.connection.offline,
        body: t.confirm.connection.offlineBody,
      });
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flushNow();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flushNow, reload, toast]);

  const hasPending = items.some((i) => i.status === 'pending');
  // a quiet word when the last waiting item has gone through
  useEffect(() => {
    if (hasPending) {
      hadPending.current = true;
    } else if (hadPending.current) {
      hadPending.current = false;
      if (!items.some((i) => i.status === 'failed')) {
        toast({ tone: 'success', title: t.confirm.connection.synced });
      }
    }
  }, [hasPending, items, toast]);
  useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => void flushNow(), 15_000);
    return () => clearInterval(timer);
  }, [hasPending, flushNow]);

  const value = useMemo<SyncValue>(
    () => ({
      userId,
      items,
      foreign,
      online,
      flushing,
      sentCount,
      enqueue,
      flushNow,
      discard,
      counts,
      retry,
    }),
    [
      userId,
      items,
      foreign,
      online,
      flushing,
      sentCount,
      enqueue,
      flushNow,
      discard,
      counts,
      retry,
    ],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}
