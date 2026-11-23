'use client';

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { ErrorState } from '@/components/states/error-state';
import { SyncProvider } from '@/components/sync/sync-provider';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, api } from '@/lib/api-client';
import type { MeDto } from '@/lib/api-schemas';
import { id as t } from '@/lib/i18n/id';
import { CACHE, idbGet, idbPut } from '@/lib/offline/idb';

/** Who is using this tablet: the part of the account the DA screens need. */
export type Identity = { id: string; fullName: string; username: string };

const IdentityContext = createContext<Identity | null>(null);

/** The signed in person. The DA pages carry no user data in their HTML (D155), so this is where it comes from. */
export function useIdentity(): Identity {
  const value = useContext(IdentityContext);
  if (!value) throw new Error('useIdentity must be used inside IdentityGate');
  return value;
}

const CACHE_KEY = 'me';

/**
 * Finds out who is signed in, then lets the DA screens and the sync of the work queue start.
 *
 * The HTML of the DA pages is the same for everyone (so it can be kept for the offline shell without
 * keeping anybody's data), which is why the person is asked here, from the server, and not
 * printed into the page. The answer is kept on the device. It is read from there only when the server
 * cannot be reached or says the session is over, never while the server can answer: a different DA
 * who just signed in on a shared tablet must never be taken for the one before.
 */
export function IdentityGate({ children }: { children: ReactNode }) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` only re-runs the load
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me = await api<MeDto>('GET', '/auth/me');
        const known: Identity = { id: me.id, fullName: me.fullName, username: me.username };
        await idbPut(CACHE, { key: CACHE_KEY, ...known });
        if (alive) setIdentity(known);
      } catch (error) {
        const unreachable =
          error instanceof ApiError && (error.status === 0 || error.status === 401);
        const cached = unreachable ? await idbGet<Identity>(CACHE, CACHE_KEY) : undefined;
        if (!alive) return;
        if (cached)
          setIdentity({ id: cached.id, fullName: cached.fullName, username: cached.username });
        else setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (failed) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-6">
        <ErrorState
          title={t.ba.identity.failedTitle}
          body={t.ba.identity.failedBody}
          onRetry={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        />
      </main>
    );
  }
  if (!identity) {
    return (
      <main
        className="mx-auto grid min-h-dvh max-w-xl content-start gap-4 px-4 pt-6"
        aria-busy="true"
        aria-label={t.common.loading}
      >
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </main>
    );
  }
  return (
    <IdentityContext.Provider value={identity}>
      <SyncProvider userId={identity.id}>{children}</SyncProvider>
    </IdentityContext.Provider>
  );
}
