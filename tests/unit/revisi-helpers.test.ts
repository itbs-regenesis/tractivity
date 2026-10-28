import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTheme, parseTheme, themeCookie } from '@/lib/theme';
import { proxy } from '@/proxy';
import { isDatabaseDown } from '@/server/auth/current-user';

describe('themeCookie', () => {
  it('writes a year long cookie for a chosen theme, readable by the server on the next visit', () => {
    expect(themeCookie('dark', false)).toBe('theme=dark; path=/; samesite=lax; max-age=31536000');
    expect(themeCookie('light', true)).toContain('; secure');
  });

  it('removes the cookie for "system"', () => {
    expect(themeCookie('system', false)).toBe('theme=; path=/; samesite=lax; max-age=0');
  });

  it('cycles system, light, dark and ignores junk', () => {
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
    expect(parseTheme('blue')).toBe('system');
    expect(parseTheme(undefined)).toBe('system');
  });
});

describe('isDatabaseDown', () => {
  it('recognises refused, reset and timed out connections, not ordinary bugs', () => {
    expect(isDatabaseDown({ code: 'ECONNREFUSED' })).toBe(true);
    expect(isDatabaseDown({ code: 'CONNECT_TIMEOUT' })).toBe(true);
    expect(isDatabaseDown({ code: '57P01' })).toBe(true); // the server is shutting down
    expect(isDatabaseDown({ cause: { code: 'ECONNRESET' } })).toBe(true);
    expect(isDatabaseDown(new Error('terminating connection due to administrator command'))).toBe(
      true,
    );
    expect(isDatabaseDown(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isDatabaseDown({ code: '23505' })).toBe(false); // a unique violation is a bug, not an outage
    expect(isDatabaseDown(null)).toBe(false);
  });
});

describe('maintenance mode in the proxy', () => {
  afterEach(() => vi.unstubAllEnvs());

  const ask = async (path: string) => {
    const { NextRequest } = await import('next/server');
    return proxy(new NextRequest(`http://app.test${path}`));
  };

  it('does nothing while it is off', async () => {
    vi.stubEnv('MAINTENANCE', 'off');
    const response = await ask('/ba');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBeTruthy();
  });

  it('answers pages with the maintenance page and status 503', async () => {
    vi.stubEnv('MAINTENANCE', 'on');
    const response = await ask('/ba/jual');
    expect(response.status).toBe(503);
    expect(response.headers.get('x-middleware-rewrite')).toContain('/pemeliharaan');
    expect(response.headers.get('retry-after')).toBe('300');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('answers the API with JSON in Indonesian, and keeps the health checks open', async () => {
    vi.stubEnv('MAINTENANCE', 'on');
    const api = await ask('/api/v1/today');
    expect(api.status).toBe(503);
    const body = (await api.json()) as { code: string; message: string; requestId: string };
    expect(body.code).toBe('MAINTENANCE');
    expect(body.message).toContain('pemeliharaan');
    expect(body.requestId).toBeTruthy();

    expect((await ask('/api/health')).status).toBe(200);
    expect((await ask('/api/ready')).status).toBe(200);
    expect((await ask('/pemeliharaan')).status).toBe(200);
  });
});

describe('rolesForDashPath', () => {
  it('uses the most specific menu entry, so the Manager only pages are closed to the SPV', async () => {
    const { rolesForDashPath } = await import('@/components/app-shell/nav-config');
    expect(rolesForDashPath('/dasbor')).toEqual(['MANAGER', 'SPV']);
    expect(rolesForDashPath('/dasbor/capaian')).toEqual(['MANAGER', 'SPV']);
    expect(rolesForDashPath('/dasbor/master')).toEqual(['MANAGER']);
    expect(rolesForDashPath('/dasbor/pengaturan')).toEqual(['MANAGER']);
    expect(rolesForDashPath('/dasbor/audit')).toEqual(['MANAGER']);
    expect(rolesForDashPath('/dasbor/audit/detail')).toEqual(['MANAGER']);
    expect(rolesForDashPath('/dasbor/uji-galat')).toEqual(['MANAGER', 'SPV']);
  });
});
