/**
 * CSRF defence for state changing requests (section 10), on top of the SameSite=Lax cookie:
 * the Origin header must be this app's own origin, the Host header must match it, and a custom
 * header must be present (a cross site form cannot set it without a CORS preflight).
 */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'uriage-sales';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isStateChanging(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

export function csrfOk(request: { method: string; headers: Headers }, appUrl: string): boolean {
  if (!isStateChanging(request.method)) return true;
  const expected = new URL(appUrl);

  if (request.headers.get('origin') !== expected.origin) return false;
  const host = request.headers.get('host');
  if (host !== null && host !== expected.host) return false;
  return request.headers.get(CSRF_HEADER) === CSRF_HEADER_VALUE;
}
