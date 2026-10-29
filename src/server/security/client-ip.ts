import { isIP } from 'node:net';

/**
 * Which front door the app sits behind, and therefore which header holds the client address.
 * - cloudflare: Cloudflare Tunnel. Only `CF-Connecting-IP` is read; Cloudflare sets it and replaces
 *   any value the client sent.
 * - caddy: Caddy on this machine. Only the LAST entry of `X-Forwarded-For` is read, the address
 *   Caddy itself saw on the connection (entries to its left are whatever the client wrote).
 * - none: nothing is trusted and the address is unknown. Per address limits then share one bucket.
 */
export const TRUSTED_PROXIES = ['cloudflare', 'caddy', 'none'] as const;
export type TrustedProxy = (typeof TRUSTED_PROXIES)[number];

const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim();
  return text && isIP(text) !== 0 ? text.toLowerCase() : null;
};

/** The client address from the one header the configured proxy is trusted for, or null. */
export function clientIp(headers: Headers, proxy: TrustedProxy): string | null {
  if (proxy === 'cloudflare') return clean(headers.get('cf-connecting-ip'));
  if (proxy === 'caddy') return clean(headers.get('x-forwarded-for')?.split(',').pop());
  return null;
}
