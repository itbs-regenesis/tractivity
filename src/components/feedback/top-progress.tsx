'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { pendingActivity, subscribeActivity } from '@/lib/activity';

/** A request shorter than this never shows the bar, so a fast screen does not flicker. */
const SHOW_AFTER_MS = 350;

/**
 * The thin bar at the top of the screen (D109). It runs while a page is being fetched (after a tap
 * on a link) and while the app waits for the server, and finishes with a quick fill and a fade. It
 * is decoration: the screens announce their own loading to a screen reader (aria-busy). With
 * reduced motion it still appears but does not glide.
 */
export function TopProgress() {
  const requests = useSyncExternalStore(subscribeActivity, pendingActivity, () => 0);
  const route = `${usePathname()}?${useSearchParams().toString()}`;
  const [navigating, setNavigating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const busy = requests > 0 || navigating;

  // a tap on a link to another page of the app starts the bar; the new route ends it
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== '_self') return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;
      if (link.hasAttribute('download')) return;
      setNavigating(true);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new route is the end of a navigation
  useEffect(() => setNavigating(false), [route]);

  // wait a moment before showing anything: a fast answer never shows the bar
  useEffect(() => {
    if (!busy) return;
    const show = window.setTimeout(
      () => {
        setVisible(true);
        setProgress((p) => p || 0.12);
      },
      navigating ? 0 : SHOW_AFTER_MS,
    );
    return () => window.clearTimeout(show);
  }, [busy, navigating]);

  // while it waits the bar creeps towards 90 percent, never reaching the end by itself
  useEffect(() => {
    if (!busy || !visible) return;
    const creep = window.setInterval(() => setProgress((p) => p + (0.9 - p) * 0.12), 220);
    return () => window.clearInterval(creep);
  }, [busy, visible]);

  // and when the wait is over it fills, then fades
  useEffect(() => {
    if (busy || !visible) return;
    setProgress(1);
    const hide = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 260);
    return () => window.clearTimeout(hide);
  }, [busy, visible]);

  return (
    <div
      aria-hidden="true"
      className="top-progress"
      style={{ transform: `scaleX(${progress})`, opacity: visible ? 1 : 0 }}
    />
  );
}
