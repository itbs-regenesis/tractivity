const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Fresh unpredictable value per request. */
export function newNonce(): string {
  return btoa(crypto.randomUUID());
}

/** Keep a caller supplied request id only if it is short and harmless, else mint one. */
export function resolveRequestId(incoming: string | null): string {
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
}

type CspOptions = {
  nonce: string;
  isDev: boolean;
  /** True when the app is served over HTTPS (APP_URL starts with https://). */
  upgradeInsecure: boolean;
};

/**
 * Strict policy: scripts run only with the per request nonce (strict-dynamic carries trust to
 * the chunks Next loads). Styles use the nonce too; inline style ATTRIBUTES are allowed because
 * Radix and charts position elements with them and they cannot execute script.
 * worker-src is explicit because strict-dynamic makes browsers ignore 'self' for script-src.
 */
export function buildCsp({ nonce, isDev, upgradeInsecure }: CspOptions): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  // Only behind TLS: on a plain http origin (local production check) it would rewrite the
  // app's own asset URLs to https and break them.
  if (upgradeInsecure) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
