import { type NextRequest, NextResponse } from 'next/server';
import { buildCsp, newNonce, resolveRequestId } from './server/security/csp';

// Runs before every matched request: assigns the request id and sets the nonce based CSP.
// Authentication and CSRF checks are added in Phase 2 and live in shared server modules.
const MAINTENANCE_PAGE = '/pemeliharaan';

/** While MAINTENANCE=on: pages show the maintenance page and the API answers 503 in Indonesian. */
function maintenance(request: NextRequest, headers: Headers, csp: string, requestId: string) {
  const path = request.nextUrl.pathname;
  const open = path === '/api/health' || path === '/api/ready' || path === MAINTENANCE_PAGE;
  if (open) return null;
  let response: NextResponse;
  if (path.startsWith('/api/')) {
    response = NextResponse.json(
      {
        code: 'MAINTENANCE',
        message: 'Aplikasi sedang dalam pemeliharaan. Coba lagi beberapa menit lagi.',
        requestId,
      },
      { status: 503 },
    );
  } else {
    const target = request.nextUrl.clone();
    target.pathname = MAINTENANCE_PAGE;
    target.search = '';
    response = NextResponse.rewrite(target, { request: { headers }, status: 503 });
  }
  response.headers.set('Retry-After', '300');
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-request-id', requestId);
  return response;
}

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
  // lets a layout know which page is being asked for (a layout does not get the path itself)
  requestHeaders.set('x-pathname', request.nextUrl.pathname);
  requestHeaders.set('Content-Security-Policy', csp);

  if (process.env.MAINTENANCE === 'on') {
    const blocked = maintenance(request, requestHeaders, csp, requestId);
    if (blocked) return blocked;
  }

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
