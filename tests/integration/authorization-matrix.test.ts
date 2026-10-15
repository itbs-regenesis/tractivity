import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../../src/server/auth/sessions';
import { newId } from '../../src/server/db/ids';
import { users } from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';
import { call, configureApi, freshIp, makeUser, type TestUser } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

/** A valid session cookie created directly, so a case can burn it (logout, deactivate) freely. */
async function cookieFor(user: TestUser): Promise<string> {
  const { token } = await createSession(db, {
    userId: user.id,
    userAgent: 'matrix',
    ip: null,
    now: new Date(),
  });
  return `uriage_session=${token}`;
}

const NOT_AUTH_ERROR = (status: number) => status !== 401 && status !== 403 && status !== 500;

/** One request to an endpoint with no body and made up path parameters: only authorization matters here. */
function probe(
  spec: (typeof ROUTES)[number]['spec'],
  cookie: string | null,
  extra: { csrf?: boolean } = {},
) {
  const params = Object.fromEntries(
    [...spec.path.matchAll(/\{(\w+)\}/g)].map((m) => [m[1] as string, newId()]),
  );
  return call(spec.method, spec.path, {
    ...(cookie && { cookie }),
    params,
    ip: freshIp(),
    ...(extra.csrf === false && { csrf: false }),
  });
}

describe('every endpoint, every kind of caller', () => {
  for (const { spec } of ROUTES) {
    const label = `${spec.method} ${spec.path} (${spec.access})`;

    it(`${label}: anonymous`, async () => {
      const response = await probe(spec, null);
      if (spec.access === 'public') {
        expect(NOT_AUTH_ERROR(response.status), `status ${response.status}`).toBe(true);
      } else {
        expect(response.status).toBe(401);
        expect(response.body.code).toBe('UNAUTHENTICATED');
      }
    });

    it(`${label}: a garbage or unknown session cookie`, async () => {
      for (const cookie of [
        'uriage_session=not-a-real-token',
        'uriage_session=',
        `uriage_session=${'a'.repeat(500)}`,
      ]) {
        const response = await probe(spec, cookie);
        if (spec.access === 'public') continue;
        expect(response.status, cookie.slice(0, 30)).toBe(401);
      }
    });

    it(`${label}: BA`, async () => {
      const ba = await makeUser(db, { role: 'sales' });
      const response = await probe(spec, await cookieFor(ba));
      if (spec.access === 'spv') {
        expect([response.status, response.body.code]).toEqual([403, 'FORBIDDEN']);
      } else {
        expect(
          NOT_AUTH_ERROR(response.status),
          `status ${response.status} ${JSON.stringify(response.body)}`,
        ).toBe(true);
      }
    });

    it(`${label}: supervisor`, async () => {
      const spv = await makeUser(db, { role: 'spv' });
      const response = await probe(spec, await cookieFor(spv));
      if (spec.access === 'sales') {
        expect([response.status, response.body.code]).toEqual([403, 'FORBIDDEN']);
      } else {
        expect(
          NOT_AUTH_ERROR(response.status),
          `status ${response.status} ${JSON.stringify(response.body)}`,
        ).toBe(true);
      }
    });

    it(`${label}: a user who must still change the temporary password`, async () => {
      const role = spec.access === 'spv' ? 'spv' : 'sales';
      const user = await makeUser(db, { role, mustChangePassword: true });
      const response = await probe(spec, await cookieFor(user));
      if (spec.access === 'public') return;
      if (spec.allowPasswordChange) {
        expect(NOT_AUTH_ERROR(response.status), `status ${response.status}`).toBe(true);
      } else {
        expect([response.status, response.body.code]).toEqual([403, 'PASSWORD_CHANGE_REQUIRED']);
      }
    });

    it(`${label}: a deactivated user with a previously valid session`, async () => {
      if (spec.access === 'public') return;
      const user = await makeUser(db, { role: spec.access === 'spv' ? 'spv' : 'sales' });
      const cookie = await cookieFor(user);
      await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));
      expect((await probe(spec, cookie)).status).toBe(401);
    });

    if (spec.method !== 'GET') {
      it(`${label}: a write without the origin and custom header is rejected before anything else`, async () => {
        const user = await makeUser(db, { role: spec.access === 'spv' ? 'spv' : 'sales' });
        const cookie = spec.access === 'public' ? null : await cookieFor(user);
        const response = await probe(spec, cookie, { csrf: false });
        expect([response.status, response.body.code]).toEqual([403, 'CSRF_REJECTED']);
      });
    }
  }
});

describe('the registry matches the route files', () => {
  function routeFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return routeFiles(full);
      return name === 'route.ts' ? [full] : [];
    });
  }

  it('has exactly one registered spec for every exported HTTP method of every route.ts', () => {
    const root = path.join('src', 'app', 'api', 'v1');
    const onDisk = routeFiles(root).flatMap((file) => {
      const apiPath = path
        .relative(root, path.dirname(file))
        .split(path.sep)
        .map((segment) => segment.replace(/^\[(\w+)\]$/, '{$1}'))
        .join('/');
      const source = readFileSync(file, 'utf8');
      return [...source.matchAll(/export const (GET|POST|PUT|PATCH|DELETE) = route\(/g)].map(
        (m) => `${m[1]} /${apiPath}`,
      );
    });
    const registered = ROUTES.map((r) => `${r.spec.method} ${r.spec.path}`);
    expect([...registered].sort()).toEqual([...onDisk].sort());
    expect(new Set(registered).size).toBe(registered.length);
  });

  it('has no handler exported in a way the scan would miss', () => {
    const root = path.join('src', 'app', 'api', 'v1');
    for (const file of routeFiles(root)) {
      const source = readFileSync(file, 'utf8');
      const exported = [
        ...source.matchAll(
          /export (?:const|function|async function) (GET|POST|PUT|PATCH|DELETE)\b/g,
        ),
      ];
      const viaRoute = [
        ...source.matchAll(/export const (?:GET|POST|PUT|PATCH|DELETE) = route\(/g),
      ];
      expect(exported.length, `${file} must export handlers only through route()`).toBe(
        viaRoute.length,
      );
    }
  });

  it('declares the access the roles table of the spec calls for (independent of the route files)', () => {
    // Written by hand from section 2 of docs/SPEC.md, not derived from the code under test.
    const expected: Record<string, string> = {
      'POST /auth/login': 'public',
      'POST /auth/logout': 'user',
      'GET /auth/me': 'user',
      'POST /auth/change-password': 'user',
      'GET /auth/sessions': 'user',
      'DELETE /auth/sessions/{id}': 'user',
      'GET /outlets': 'user', // BA need the list to choose where they are
      'POST /outlets': 'spv',
      'PATCH /outlets/{id}': 'spv',
      'GET /me/outlet': 'sales', // only a BA works at an outlet
      'PUT /me/outlet': 'sales',
      'GET /products': 'user',
      'POST /products': 'spv',
      'PATCH /products/{id}': 'spv',
      'POST /products/import': 'spv',
      'GET /users': 'spv',
      'POST /users': 'spv',
      'PATCH /users/{id}': 'spv',
      'POST /users/{id}/reset-password': 'spv',
      'GET /outlet-prices': 'spv',
      'POST /outlet-prices': 'spv',
      'PATCH /outlet-prices/{id}': 'spv',
      // stock and sales: a BA works at one outlet, a supervisor sees and corrects all of them
      'GET /stock': 'user', // a BA: the active outlet; a supervisor: any outlet
      'POST /stock/opening': 'user', // a BA if it is their outlet and not yet counted, or a supervisor
      'POST /stock/opening/sku': 'user',
      'GET /sales/catalog': 'sales', // the sell screen is the BA's
      'GET /sales': 'user', // a BA only their own, enforced in the service
      'POST /sales': 'user', // a BA at their outlet, or a supervisor backdated correction
      'GET /sales/{id}': 'user',
      'POST /sales/{id}/void': 'user', // a BA within the window, a supervisor any time
      // requests: a BA files and withdraws, a supervisor decides
      'GET /requests': 'user',
      'POST /requests': 'sales',
      'GET /requests/{id}': 'user',
      'POST /requests/{id}/approve': 'spv',
      'POST /requests/{id}/reject': 'spv',
      'POST /requests/{id}/cancel': 'sales',
      'POST /requests/{id}/receive': 'sales',
      'POST /stock/direct': 'spv',
      'GET /notifications': 'user',
      'POST /notifications/read': 'user',
      'GET /notifications/unread-count': 'user',
      // targets and the BA home: a BA sees only their own, a supervisor edits everyone's
      'GET /home': 'sales',
      'GET /targets/me': 'sales',
      'GET /targets': 'spv',
      'PUT /targets': 'spv',
      'POST /targets/copy': 'spv',
      // analytics are the supervisor's: a BA sees their own summary on the home
      'GET /analytics/overview': 'spv',
      'GET /analytics/breakdown': 'spv',
      'GET /analytics/heatmap': 'spv',
      'GET /analytics/promotions': 'spv',
      'GET /analytics/stock-matrix': 'spv',
      'GET /analytics/restock': 'spv',
      'GET /analytics/live': 'spv',
      'GET /stock/ledger': 'spv',
      // management screens of the supervisor
      'GET /promotions': 'spv',
      'POST /promotions': 'spv',
      'PUT /promotions/{id}': 'spv',
      'PATCH /promotions/{id}': 'spv',
      'POST /promotions/simulate': 'spv',
      'GET /audit': 'spv',
      'GET /settings': 'spv',
      'PATCH /settings': 'spv',
      'GET /exports/{kind}': 'spv',
    };
    const actual = Object.fromEntries(
      ROUTES.map((r) => [`${r.spec.method} ${r.spec.path}`, r.spec.access]),
    );
    expect(actual).toEqual(expected);
  });

  it('declares who may call every endpoint', () => {
    for (const { spec } of ROUTES) {
      expect(['public', 'user', 'sales', 'spv'], spec.path).toContain(spec.access);
      expect(spec.summary.length, spec.path).toBeGreaterThan(5);
    }
    // only sign in is public
    expect(ROUTES.filter((r) => r.spec.access === 'public').map((r) => r.spec.path)).toEqual([
      '/auth/login',
    ]);
  });
});

describe("a BA never sees another BA's data", () => {
  it("cannot read or revoke another user's sessions", async () => {
    const a = await makeUser(db);
    const b = await makeUser(db);
    const cookieA = await cookieFor(a);
    const cookieB = await cookieFor(b);

    const listA = await call('GET', '/auth/sessions', { cookie: cookieA });
    expect(listA.body.items).toHaveLength(1);
    const listB = await call('GET', '/auth/sessions', { cookie: cookieB });
    const bSessionId = listB.body.items[0].id;
    expect(listA.body.items[0].id).not.toBe(bSessionId);

    const attack = await call('DELETE', '/auth/sessions/{id}', {
      cookie: cookieA,
      params: { id: bSessionId },
    });
    expect(attack.status).toBe(404);
    expect((await call('GET', '/auth/me', { cookie: cookieB })).status).toBe(200); // B is still signed in
  });

  it("keeps each BA's active outlet separate", async () => {
    const spv = await makeUser(db, { role: 'spv' });
    const cookieSpv = await cookieFor(spv);
    const created = await call('POST', '/outlets', {
      cookie: cookieSpv,
      body: {
        code: `ISO${Date.now().toString(36).toUpperCase()}`.slice(0, 12),
        name: 'Outlet Isolasi',
        city: 'Jakarta',
      },
    });
    expect(created.status).toBe(201);

    const a = await cookieFor(await makeUser(db));
    const b = await cookieFor(await makeUser(db));
    expect(
      (await call('PUT', '/me/outlet', { cookie: a, body: { outletId: created.body.id } })).status,
    ).toBe(200);
    expect((await call('GET', '/me/outlet', { cookie: a })).body.outlet.id).toBe(created.body.id);
    expect((await call('GET', '/me/outlet', { cookie: b })).body).toEqual({
      outlet: null,
      since: null,
    });
  });

  it('cannot reach any supervisor data: users, prices, inactive records', async () => {
    const ba = await cookieFor(await makeUser(db));
    for (const [method, route] of [
      ['GET', '/users'],
      ['GET', '/outlet-prices'],
      ['POST', '/users'],
      ['POST', '/products/import'],
    ] as const) {
      expect((await call(method, route, { cookie: ba })).status, route).toBe(403);
    }
    expect(
      (await call('GET', '/outlets', { cookie: ba, query: { includeInactive: 'true' } })).status,
    ).toBe(403);
  });

  it('only ever sees products that can be sold, whatever the filter says', async () => {
    const spv = await cookieFor(await makeUser(db, { role: 'spv' }));
    const sku = `HIDE-${Date.now().toString(36).toUpperCase()}`;
    const made = await call('POST', '/products', {
      cookie: spv,
      body: {
        skuCode: sku,
        name: 'Produk Tersembunyi',
        category: 'Uji',
        basePrice: 1000,
        isActive: false,
      },
    });
    expect(made.status).toBe(201);

    const ba = await cookieFor(await makeUser(db));
    for (const query of [{ q: sku }, { q: sku, active: 'false' }]) {
      const list = await call('GET', '/products', { cookie: ba, query });
      expect(list.body.items, JSON.stringify(query)).toEqual([]);
    }
    const asSpv = await call('GET', '/products', {
      cookie: spv,
      query: { q: sku, active: 'false' },
    });
    expect(asSpv.body.items).toHaveLength(1);
  });

  it('a supervisor cannot use the BA only outlet endpoint', async () => {
    const spv = await cookieFor(await makeUser(db, { role: 'spv' }));
    expect((await call('GET', '/me/outlet', { cookie: spv })).status).toBe(403);
  });
});
