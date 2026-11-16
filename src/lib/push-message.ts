/**
 * What the service worker does with a push message (D147), kept apart so it can be tested without
 * a browser. The worker only shows what these functions return.
 */
export type PushData = { title: string; body: string; url: string; tag: string };

const FALLBACK: PushData = { title: 'Tractivity', body: '', url: '/', tag: 'tractivity' };

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length > 0 ? value.slice(0, max) : null;

/** Reads the message; anything unreadable or odd falls back to the app name and the home page. */
export function parsePushData(raw: unknown): PushData {
  if (typeof raw !== 'object' || raw === null) return FALLBACK;
  const input = raw as Record<string, unknown>;
  return {
    title: text(input.title, 120) ?? FALLBACK.title,
    body: text(input.body, 300) ?? FALLBACK.body,
    url: text(input.url, 500) ?? FALLBACK.url,
    tag: text(input.tag, 80) ?? FALLBACK.tag,
  };
}

/** A tapped notification may open a page of this app only, whatever the message says. */
export function safeTarget(url: string, origin: string): string {
  try {
    const target = new URL(url, origin);
    return target.origin === origin ? target.href : new URL('/', origin).href;
  } catch {
    return new URL('/', origin).href;
  }
}
