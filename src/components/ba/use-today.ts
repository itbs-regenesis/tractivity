'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSync } from '@/components/sync/sync-provider';
import { businessDateOf } from '@/domain/dates';
import { ApiError, api } from '@/lib/api-client';
import type { TodayDto } from '@/lib/api-schemas-work';
import { CACHE, idbGet, idbPut } from '@/lib/offline/idb';
import { applyPending, type LocalToday } from '@/lib/offline/pending';

type State =
  | { status: 'loading' }
  | { status: 'ready'; data: TodayDto; offline: boolean }
  | { status: 'error'; error: unknown };

/**
 * The BA's work day. It loads from the server and keeps the last good answer on the device, so the
 * screens still work with no signal: the answer is then the saved one with everything waiting in
 * the outbox laid on top of it.
 */
export function useToday(): {
  status: State['status'];
  today: LocalToday | null;
  offline: boolean;
  error: unknown;
  reload: () => void;
} {
  const { items, sentCount, userId } = useSync();
  const [state, setState] = useState<State>({ status: 'loading' });

  const load = useCallback(async () => {
    try {
      const data = await api<TodayDto>('GET', '/today');
      await idbPut(CACHE, { key: `today:${userId}`, data });
      setState({ status: 'ready', data, offline: false });
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        const cached = await idbGet<{ data: TodayDto }>(CACHE, `today:${userId}`);
        // a saved answer from another day describes a work day that is over
        if (cached && cached.data.businessDate === businessDateOf(new Date())) {
          setState({ status: 'ready', data: cached.data, offline: true });
          return;
        }
      }
      setState({ status: 'error', error });
    }
  }, [userId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload whenever something reached the server
  useEffect(() => {
    void load();
  }, [load, sentCount]);

  const today = useMemo(
    () => (state.status === 'ready' ? applyPending(state.data, items) : null),
    [state, items],
  );
  return {
    status: state.status,
    today,
    offline: state.status === 'ready' && state.offline,
    error: state.status === 'error' ? state.error : null,
    reload: () => void load(),
  };
}
