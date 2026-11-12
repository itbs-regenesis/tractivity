import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTES } from '@/server/http/registry';

const ROOT = 'src/app/api/v1';

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return entry === 'route.ts' ? [full] : [];
  });
}

describe('the route registry', () => {
  const files = routeFiles(ROOT).map((f) => f.replaceAll('\\', '/'));

  it('lists every route file on disk, so no endpoint escapes the authorization tests', () => {
    const registry = readFileSync('src/server/http/registry.ts', 'utf8');
    for (const file of files) {
      const rel = file.slice(`${ROOT}/`.length, -'/route.ts'.length);
      expect(registry, rel).toContain(`'@/app/api/v1/${rel}/route'`);
    }
  });

  it('declares a path, a method and who may call it for every endpoint', () => {
    expect(ROUTES.length).toBeGreaterThan(60);
    for (const { spec } of ROUTES) {
      expect(spec.path.startsWith('/'), spec.path).toBe(true);
      const ok =
        spec.access === 'public' ||
        spec.access === 'any' ||
        (Array.isArray(spec.access) && spec.access.length > 0);
      expect(ok, `${spec.method} ${spec.path}`).toBe(true);
    }
  });

  it('has no duplicate method and path', () => {
    const keys = ROUTES.map((r) => `${r.spec.method} ${r.spec.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps every write endpoint closed to the roles the spec denies', () => {
    const roles = (method: string, p: string) => {
      const found = ROUTES.find((r) => r.spec.method === method && r.spec.path === p);
      if (!found) throw new Error(`no route ${method} ${p}`);
      const access = found.spec.access;
      if (!Array.isArray(access)) return access;
      // the Superadmin does everything a Manager does (D125): compare the three original roles
      return access.filter((role) => role !== 'SUPERADMIN');
    };
    // the spec table, row by row
    expect(roles('POST', '/kpis')).toEqual(['MANAGER']);
    expect(roles('POST', '/targets')).toEqual(['MANAGER']);
    expect(roles('PATCH', '/targets/{id}')).toEqual(['MANAGER']);
    expect(roles('POST', '/kpis/{id}/deactivate')).toEqual(['MANAGER']);
    expect(roles('POST', '/regions')).toEqual(['MANAGER']);
    expect(roles('POST', '/outlets')).toEqual(['MANAGER']);
    expect(roles('POST', '/products')).toEqual(['MANAGER']);
    expect(roles('POST', '/guardian/reports')).toEqual(['MANAGER']);
    expect(roles('POST', '/non-working')).toEqual(['MANAGER']);
    expect(roles('PATCH', '/settings')).toEqual(['MANAGER']);
    expect(roles('POST', '/sales/{id}/correct')).toEqual(['MANAGER']);
    expect(roles('POST', '/shifts/open')).toEqual(['BA']);
    expect(roles('POST', '/shifts/close')).toEqual(['BA']);
    expect(roles('POST', '/sales')).toEqual(['BA']);
    expect(roles('GET', '/analytics/overview')).toEqual(['MANAGER', 'SPV']);
    expect(roles('GET', '/performance')).toEqual(['BA']);
  });

  it('gives the Superadmin every Manager route and keeps the system routes to the Superadmin alone', () => {
    for (const { spec } of ROUTES) {
      const access = spec.access;
      if (!Array.isArray(access)) continue;
      if (access.includes('MANAGER')) {
        expect(access, `${spec.method} ${spec.path}`).toContain('SUPERADMIN');
      }
      if (spec.path.startsWith('/system/') || spec.path.endsWith('/set-password')) {
        expect(access, `${spec.method} ${spec.path}`).toEqual(['SUPERADMIN']);
      }
      // nothing a BA may do is a Superadmin only route, and the SPV never gets a Superadmin route
      if (access.includes('SUPERADMIN') && !access.includes('MANAGER')) {
        expect(access).toEqual(['SUPERADMIN']);
      }
    }
  });
});
