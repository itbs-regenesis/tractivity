'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api-client';
import { id as t } from '@/lib/i18n/id';

const STORAGE_KEY = 'tractivity:last-activity';
/** The person is warned this long before the session ends. */
const WARN_BEFORE_MS = 2 * 60 * 1000;
/** The server hears that the person is active at most this often. */
const PING_EVERY_MS = 60 * 1000;
/** How often the clocks are compared. Timestamps, not a countdown, so sleep and tab switches are safe. */
const TICK_MS = 5 * 1000;
const EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;

function readStored(): number {
  try {
    return Number(window.localStorage.getItem(STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeStored(at: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(at));
  } catch {
    // storage can be blocked; the in memory time still works for this tab
  }
}

/**
 * Signs the person out after a quiet spell (R3.4), on top of the server rule that ends the session
 * by itself. It warns two minutes before the end with a button to stay, and at the end it signs out
 * and goes to the sign in page with a clear message.
 *
 *  - Interaction means a tap, a key, a scroll or a wheel turn, in ANY open tab of the app (the time
 *    is shared through the browser storage), so working in one tab never signs out the other.
 *  - The clocks are compared as timestamps every few seconds and on coming back to the tab, so a
 *    tablet that slept or a tab left in the background cannot miss the end.
 *  - While the person is active the server is told at most once a minute; a background poll or the
 *    sync of the offline queue never counts as the person being active.
 *  - Signing out here leaves the offline queue alone: it stays on the device and is sent after the
 *    same person signs in again.
 */
export function IdleGuard({ idleMinutes, staff }: { idleMinutes: number; staff: boolean }) {
  const router = useRouter();
  const idleMs = idleMinutes * 60 * 1000;
  const last = useRef(Date.now());
  const lastPing = useRef(Date.now());
  const pinged = useRef(last.current);
  const leaving = useRef(false);
  const [warning, setWarning] = useState(false);

  const touch = useCallback(() => {
    const now = Date.now();
    last.current = now;
    // the storage is written at most once a second: scrolling fires many events
    if (now - readStored() > 1000) writeStored(now);
  }, []);

  const ping = useCallback(async () => {
    lastPing.current = Date.now();
    pinged.current = last.current;
    try {
      await api('POST', '/auth/activity');
    } catch {
      // offline or already signed out: the server rule and the next check handle it
    }
  }, []);

  const signOut = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      await api('POST', '/auth/logout');
    } catch {
      // the session may already be over on the server, which is the same result
    }
    router.replace('/login?alasan=idle');
    router.refresh();
  }, [router]);

  const stay = useCallback(() => {
    touch();
    setWarning(false);
    void ping();
  }, [touch, ping]);

  useEffect(() => {
    writeStored(Date.now());
    const onActivity = () => touch();
    for (const name of EVENTS) window.addEventListener(name, onActivity, { passive: true });

    const check = () => {
      if (leaving.current) return;
      const now = Date.now();
      // another tab may have been used more recently than this one
      const lastActive = Math.max(last.current, readStored());
      const quietFor = now - lastActive;
      if (quietFor >= idleMs) {
        setWarning(false);
        void signOut();
        return;
      }
      setWarning(quietFor >= idleMs - WARN_BEFORE_MS);
      // tell the server the person is active, once a minute at most, and only if they were
      if (lastActive > pinged.current && now - lastPing.current >= PING_EVERY_MS) {
        pinged.current = lastActive;
        lastPing.current = now;
        void api('POST', '/auth/activity').catch(() => undefined);
      }
    };
    const timer = window.setInterval(check, TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, onActivity);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, [idleMs, signOut, touch]);

  return (
    <Dialog open={warning} onOpenChange={(open) => !open && stay()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.session.warnTitle}</DialogTitle>
          <DialogDescription>{staff ? t.session.warnBody : t.session.warnBodyBa}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => void signOut()}>
            {t.session.signOutNow}
          </Button>
          <Button onClick={stay}>{t.session.stay}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
