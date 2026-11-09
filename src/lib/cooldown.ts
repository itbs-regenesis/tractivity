'use client';

import { useSyncExternalStore } from 'react';

/** Sent on window when the server answers 429, so one place can tell the person. */
export const RATE_LIMITED_EVENT = 'tractivity:rate-limited';

let until = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let seconds = 0;

function tick(): void {
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  if (left !== seconds) {
    seconds = left;
    for (const listener of listeners) listener();
  }
  if (left === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** The server said "too many requests, wait this long": actions that cause load switch off. */
export function startCooldown(waitSeconds: number): void {
  until = Math.max(until, Date.now() + Math.max(1, waitSeconds) * 1000);
  tick();
  if (!timer && seconds > 0) timer = setInterval(tick, 500);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RATE_LIMITED_EVENT, { detail: { seconds: waitSeconds } }));
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Seconds left of the wait the server asked for; 0 when buttons may be used. */
export function useCooldown(): number {
  return useSyncExternalStore(
    subscribe,
    () => seconds,
    () => 0,
  );
}
