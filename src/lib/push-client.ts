/**
 * The browser side of push notifications (D147). Everything is feature detected: an old tablet
 * browser simply reports "unsupported" and the app works as before. Nothing is asked of the
 * person until they press a button or answer the prompt.
 */
import { api } from './api-client';
import type { NotificationConfigDto } from './api-schemas-notify';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return pushSupported() ? Notification.permission : 'unsupported';
}

/** An iPhone or iPad in the browser: push exists only after "Add to Home Screen" there. */
export function needsHomeScreenInstall(): boolean {
  if (typeof navigator === 'undefined') return false;
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return apple && !standalone;
}

/** The server gives the key as URL safe base64; the browser wants bytes. */
function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** True when the subscription was made with this key (or the browser does not say). */
export function sameKey(sub: Pick<PushSubscription, 'options'>, key: Uint8Array): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((value, i) => value === key[i]);
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  // the worker is registered a moment after the first page load; wait a little, not forever
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
  ]);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  // without the permission there can be no subscription, so there is nothing to wait for
  if (!pushSupported() || Notification.permission !== 'granted') return null;
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

function toBody(sub: PushSubscription) {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  };
}

export type EnableResult = 'ok' | 'denied' | 'failed' | 'unsupported';

/** Asks permission (the browser shows its own dialog), subscribes and tells the server. */
export async function enablePush(publicKey: string): Promise<EnableResult> {
  if (!pushSupported()) return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'failed';
    const reg = await registration();
    if (!reg) return 'failed';
    const key = keyBytes(publicKey);
    let sub = await reg.pushManager.getSubscription();
    // a subscription made with another key (the server keys were changed) can never be written to:
    // the push service answers 403. Start again with the key the server has now.
    if (sub && !sameKey(sub, key)) {
      await sub.unsubscribe().catch(() => false);
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api<NotificationConfigDto>('POST', '/notifications/subscriptions', { body: toBody(sub) });
    return 'ok';
  } catch {
    return 'failed';
  }
}

/** Turns the notifications off on this device: the server forgets it and so does the browser. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    await api('DELETE', '/notifications/subscriptions', { query: { endpoint: sub.endpoint } });
  } finally {
    await sub.unsubscribe().catch(() => false);
  }
}

/**
 * Makes sure the server knows this device under the person who is signed in now (a shared
 * tablet changes hands). Silent: it never asks for anything and never shows an error.
 */
export async function syncPush(): Promise<void> {
  try {
    if (notificationPermission() !== 'granted') return;
    const sub = await currentSubscription();
    if (sub) await api('POST', '/notifications/subscriptions', { body: toBody(sub) });
  } catch {
    // the next visit tries again
  }
}

/** Before signing out: this person stops receiving notifications on this device. */
export async function forgetDevice(): Promise<void> {
  try {
    const sub = await currentSubscription();
    if (sub)
      await api('DELETE', '/notifications/subscriptions', { query: { endpoint: sub.endpoint } });
  } catch {
    // signing out must never wait on this
  }
}

const ASKED_KEY = 'tractivity-notify-asked';
const ASKED_DAYS = 7;

export function promptDismissed(now = Date.now()): boolean {
  try {
    const at = Number(window.localStorage.getItem(ASKED_KEY));
    return Number.isFinite(at) && at > 0 && now - at < ASKED_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

export function dismissPrompt(now = Date.now()): void {
  try {
    window.localStorage.setItem(ASKED_KEY, String(now));
  } catch {
    // private window: it will ask again, which is acceptable
  }
}
