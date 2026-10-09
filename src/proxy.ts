import { type NextRequest, NextResponse } from 'next/server';
import { buildCsp, newNonce, resolveRequestId } from './server/security/csp';

// Runs before every matched request: assigns the request id and sets the nonce based CSP.
// Authentication and CSRF checks are added in Phase 2 and live in shared server modules.
export function proxy(request: NextRequest): NextResponse {
  const requestId = resolveRequestId(request.headers.get('x-request-id'));
  const nonce = newNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === 'development',
    upgradeInsecure: (process.env.APP_URL ?? '').startsWith('https://'),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-request-id', requestId);
  return response;
}

export const config = {
  matcher: [
    {
      // Skip static assets, icons, the manifest and the service worker route.
      source: '/((?!_next/static|_next/image|favicon.ico|icons/|serwist/|manifest.webmanifest).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
