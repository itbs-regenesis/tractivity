import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildOpenApi } from '@/server/http/openapi';
import { ROUTES } from '@/server/http/registry';

type Operation = {
  tags: string[];
  summary: string;
  'x-access': string;
  security: unknown[];
  responses: Record<string, unknown>;
  requestBody?: unknown;
  parameters?: Array<{ name: string; in: string }>;
};

describe('docs/openapi.json', () => {
  const generated = buildOpenApi() as { paths: Record<string, Record<string, Operation>> };

  it('is up to date: run `pnpm docs:openapi` after changing an endpoint', () => {
    const committed = JSON.parse(readFileSync('docs/openapi.json', 'utf8'));
    expect(committed).toEqual(JSON.parse(JSON.stringify(generated)));
  });

  it('documents every registered endpoint exactly once', () => {
    const documented = Object.entries(generated.paths).flatMap(([p, ops]) =>
      Object.keys(ops).map((m) => `${m.toUpperCase()} ${p.replace('/api/v1', '')}`),
    );
    const registered = ROUTES.map((r) => `${r.spec.method} ${r.spec.path}`);
    expect(documented.sort()).toEqual(registered.sort());
  });

  it('describes access, errors, inputs and the session security for every operation', () => {
    for (const [path, operations] of Object.entries(generated.paths)) {
      for (const [method, op] of Object.entries(operations)) {
        const where = `${method} ${path}`;
        expect(op.tags.length, where).toBe(1);
        expect(op.summary.length, where).toBeGreaterThan(5);
        const access = op['x-access'];
        expect(
          access === 'public' ||
            access === 'any' ||
            access.split(',').every((r) => ['SUPERADMIN', 'MANAGER', 'SPV', 'BA'].includes(r)),
          where,
        ).toBe(true);
        expect(op.responses.default, where).toBeDefined();
        expect(op.security.length > 0, where).toBe(op['x-access'] !== 'public');
        if (
          ['post', 'put', 'patch'].includes(method) &&
          !path.endsWith('/logout') &&
          !path.endsWith('/cancel') &&
          !path.endsWith('/reset-password') &&
          !path.endsWith('/setup') &&
          !path.endsWith('/register/options') &&
          !path.endsWith('/login/options') &&
          !path.endsWith('/auth/activity') &&
          !path.endsWith('/finalize') &&
          !path.endsWith('/reopen') &&
          !path.endsWith('/recompute') &&
          !path.endsWith('/notifications/test')
        ) {
          expect(op.requestBody, where).toBeDefined();
        }
        for (const match of path.matchAll(/\{(\w+)\}/g)) {
          expect(
            op.parameters?.some((p) => p.in === 'path' && p.name === match[1]),
            where,
          ).toBe(true);
        }
      }
    }
  });
});
