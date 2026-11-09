import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { UserRole } from '../../src/domain/enums';
import { newId } from '../../src/server/db/ids';
import { users } from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';
import { call, configureApi, freshIp, makeUser, sessionCookie, type TestUser } from './api-helpers';
import { createBa, createOutlet, createRegion, open } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const NOT_AUTH_ERROR = (status: number) => status !== 401 && status !== 403 && status !== 500;
const ROLES: UserRole[] = ['MANAGER', 'SPV', 'BA'];

/** One request with made up path parameters and no body: only authorization matters here. */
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

const allowed = (access: (typeof ROUTES)[number]['spec']['access'], role: UserRole): boolean =>
  access === 'public' || access === 'any' || access.includes(role);

describe('every endpoint, every kind of caller', () => {
  for (const { spec } of ROUTES) {
    const label = `${spec.method} ${spec.path}`;

    it(`${label}: anonymous and garbage sessions`, async () => {
      const anonymous = await probe(spec, null);
      if (spec.access === 'public') {
        expect(NOT_AUTH_ERROR(anonymous.status), `status ${anonymous.status}`).toBe(true);
        return;
      }
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.code).toBe('UNAUTHENTICATED');
      for (const cookie of [
        'tractivity_session=not-a-real-token',
        'tractivity_session=',
        `tractivity_session=${'a'.repeat(500)}`,
      ]) {
        expect((await probe(spec, cookie)).status, cookie.slice(0, 30)).toBe(401);
      }
    });

    for (const role of ROLES) {
      it(`${label}: ${role}`, async () => {
        const user = await makeUser(db, { role });
        const response = await probe(spec, await sessionCookie(db, user));
        if (allowed(spec.access, role)) {
          expect(
            NOT_AUTH_ERROR(response.status),
            `status ${response.status} ${JSON.stringify(response.body)}`,
          ).toBe(true);
        } else {
          expect([response.status, response.body.code]).toEqual([403, 'FORBIDDEN']);
        }
      });
    }

    it(`${label}: must change the temporary password first`, async () => {
      if (spec.access === 'public') return;
      const role: UserRole = Array.isArray(spec.access) ? (spec.access[0] as UserRole) : 'BA';
      const user = await makeUser(db, { role, mustChangePassword: true });
      const response = await probe(spec, await sessionCookie(db, user));
      if (spec.allowSetup) {
        expect(NOT_AUTH_ERROR(response.status), `status ${response.status}`).toBe(true);
      } else {
        expect([response.status, response.body.code]).toEqual([403, 'PASSWORD_CHANGE_REQUIRED']);
      }
    });

    it(`${label}: a Manager or SPV without two factor yet`, async () => {
      if (spec.access === 'public') return;
      const role: UserRole =
        Array.isArray(spec.access) && spec.access.includes('MANAGER') ? 'MANAGER' : 'SPV';
      const user = await makeUser(db, { role, totp: 'off' });
      const response = await probe(spec, await sessionCookie(db, user));
      if (Array.isArray(spec.access) && !spec.access.includes(role)) return; // BA only routes
      if (spec.allowSetup) {
        expect(NOT_AUTH_ERROR(response.status), `status ${response.status}`).toBe(true);
      } else {
        expect([response.status, response.body.code]).toEqual([403, 'TOTP_SETUP_REQUIRED']);
      }
    });

    it(`${label}: a deactivated user with a session from before`, async () => {
      if (spec.access === 'public') return;
      const role: UserRole = Array.isArray(spec.access) ? (spec.access[0] as UserRole) : 'BA';
      const user = await makeUser(db, { role });
      const cookie = await sessionCookie(db, user);
      await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));
      expect((await probe(spec, cookie)).status).toBe(401);
    });

    if (spec.method !== 'GET') {
      it(`${label}: a write without the origin and custom header is refused first`, async () => {
        const role: UserRole = Array.isArray(spec.access) ? (spec.access[0] as UserRole) : 'BA';
        const user = await makeUser(db, { role });
        const cookie = spec.access === 'public' ? null : await sessionCookie(db, user);
        const response = await probe(spec, cookie, { csrf: false });
        expect([response.status, response.body.code]).toEqual([403, 'CSRF_REJECTED']);
      });
    }
  }
});

/** The permission table of the spec (section 3), every "no" cell as a real request. */
describe('spec section 3: who may do what', () => {
  let manager: TestUser;
  let spv: TestUser;
  let ba: Awaited<ReturnType<typeof createBa>>;
  let otherBa: TestUser;
  let cookies: Record<string, string>;
  let saleId: string;
  let shiftId: string;

  beforeAll(async () => {
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const outlet2 = await createOutlet(db, region.id);
    manager = await makeUser(db, { role: 'MANAGER' });
    spv = await makeUser(db, { role: 'SPV' });
    ba = await createBa(db, region.id);
    otherBa = await createBa(db, region.id);
    cookies = {
      manager: await sessionCookie(db, manager),
      spv: await sessionCookie(db, spv),
      ba: await sessionCookie(db, ba),
      otherBa: await sessionCookie(db, otherBa),
    };
    // a real work day and sale to test ownership with; products come from the seed or fixtures
    const { createProducts } = await import('./fixtures');
    await createProducts(db, 3);
    const shift = await open(db, ba, outlet.id);
    shiftId = shift.id;
    await open(db, otherBa, outlet2.id);
    const { activeProductIds } = await import('./fixtures');
    const productId = (await activeProductIds(db))[0] as string;
    const sale = await call('POST', '/sales', {
      cookie: cookies.ba as string,
      body: { clientUuid: crypto.randomUUID(), items: [{ productId, qty: 1 }] },
    });
    expect(sale.status).toBe(201);
    saleId = sale.body.id;
  });

  const forbidden = (response: { status: number; body: { code?: string } }, code = 'FORBIDDEN') =>
    expect([response.status, response.body.code]).toEqual([403, code]);

  it('dashboards: a BA sees none of them', async () => {
    for (const path of [
      '/analytics/overview',
      '/analytics/ba-ranking',
      '/attainment',
      '/anomalies',
      '/kpis',
      '/guardian/reconciliation',
    ]) {
      forbidden(
        await call('GET', path, {
          cookie: cookies.ba as string,
          query: {
            from: '2026-01-01',
            to: '2026-01-31',
            period: 'MONTHLY',
            date: '2026-01-10',
            month: '2026-01',
          },
        }),
      );
    }
  });

  it('KPIs and targets: only a Manager creates, changes or switches them off', async () => {
    const body = { name: 'Uji', metric: 'unit_terjual', period: 'MONTHLY' };
    for (const who of ['spv', 'ba']) {
      forbidden(await call('POST', '/kpis', { cookie: cookies[who] as string, body }));
      forbidden(
        await call('PATCH', '/kpis/{id}', {
          cookie: cookies[who] as string,
          params: { id: newId() },
          body: { name: 'Baru' },
        }),
      );
      forbidden(
        await call('POST', '/kpis/{id}/deactivate', {
          cookie: cookies[who] as string,
          params: { id: newId() },
          body: {},
        }),
      );
      forbidden(
        await call('POST', '/targets', {
          cookie: cookies[who] as string,
          body: { seriesId: newId(), scope: 'ALL', value: 5 },
        }),
      );
      forbidden(
        await call('PATCH', '/targets/{id}', {
          cookie: cookies[who] as string,
          params: { id: newId() },
          body: { value: 9 },
        }),
      );
      forbidden(
        await call('POST', '/targets/{id}/deactivate', {
          cookie: cookies[who] as string,
          params: { id: newId() },
          body: {},
        }),
      );
    }
  });

  it('master data and settings: a Manager only', async () => {
    for (const who of ['spv', 'ba']) {
      forbidden(
        await call('POST', '/regions', {
          cookie: cookies[who] as string,
          body: { name: 'X wilayah' },
        }),
      );
      forbidden(
        await call('POST', '/outlets', {
          cookie: cookies[who] as string,
          body: { name: 'X', city: 'Y', regionId: newId() },
        }),
      );
      forbidden(
        await call('POST', '/products', {
          cookie: cookies[who] as string,
          body: { range: 'X', name: 'Produk X', channel: 'RETAIL' },
        }),
      );
      forbidden(
        await call('POST', '/products/import', {
          cookie: cookies[who] as string,
          body: { csv: 'range,name,channel\nA,B,RETAIL' },
        }),
      );
      forbidden(
        await call('PATCH', '/settings', {
          cookie: cookies[who] as string,
          body: { max_stock_qty: 100 },
        }),
      );
      forbidden(await call('GET', '/audit', { cookie: cookies[who] as string }));
    }
  });

  it('days off: a Manager only to change, SPV can look', async () => {
    forbidden(
      await call('POST', '/non-working', {
        cookie: cookies.spv as string,
        body: { baIds: [ba.id], from: '2026-10-01', to: '2026-10-01', reason: 'cuti' },
      }),
    );
    expect(
      (
        await call('GET', '/non-working', {
          cookie: cookies.spv as string,
          query: { from: '2026-10-01', to: '2026-10-31' },
        })
      ).status,
    ).toBe(200);
    forbidden(
      await call('DELETE', '/non-working/{id}', {
        cookie: cookies.spv as string,
        params: { id: newId() },
      }),
    );
  });

  it('Guardian: an SPV sees the results but cannot import', async () => {
    forbidden(
      await call('POST', '/guardian/reports', {
        cookie: cookies.spv as string,
        query: { month: '2026-10' },
      }),
    );
    forbidden(
      await call('PUT', '/guardian/reports/{id}/mapping', {
        cookie: cookies.spv as string,
        params: { id: newId() },
        body: { mapping: { headerRow: 0, outlet: 0, product: 1, qty: 2, date: null } },
      }),
    );
    forbidden(
      await call('POST', '/guardian/reports/{id}/finalize', {
        cookie: cookies.spv as string,
        params: { id: newId() },
      }),
    );
    const view = await call('GET', '/guardian/reconciliation', {
      cookie: cookies.spv as string,
      query: { month: '2026-10' },
    });
    expect(view.status).toBe(200);
    expect(view.body.status).toBe('SEMENTARA');
  });

  it('opening, closing and selling are for BAs only, not for Manager or SPV', async () => {
    const counts = [{ productId: newId(), qty: 1 }];
    for (const who of ['manager', 'spv']) {
      forbidden(
        await call('POST', '/shifts/open', {
          cookie: cookies[who] as string,
          body: { clientUuid: crypto.randomUUID(), outletId: newId(), counts },
        }),
      );
      forbidden(
        await call('POST', '/shifts/close', {
          cookie: cookies[who] as string,
          body: { shiftId: newId(), counts },
        }),
      );
      forbidden(
        await call('POST', '/sales', {
          cookie: cookies[who] as string,
          body: { clientUuid: crypto.randomUUID(), items: [{ productId: newId(), qty: 1 }] },
        }),
      );
    }
  });

  it('corrections: a Manager with a reason; an SPV never; a BA only on their own current day', async () => {
    forbidden(
      await call('POST', '/sales/{id}/void', {
        cookie: cookies.spv as string,
        params: { id: saleId },
        body: { reason: 'uji coba' },
      }),
    );
    forbidden(
      await call('POST', '/sales/{id}/correct', {
        cookie: cookies.spv as string,
        params: { id: saleId },
        body: { items: [{ productId: newId(), qty: 1 }], reason: 'uji' },
      }),
    );
    forbidden(
      await call('POST', '/sales/{id}/correct', {
        cookie: cookies.ba as string,
        params: { id: saleId },
        body: { items: [{ productId: newId(), qty: 1 }], reason: 'uji' },
      }),
    );
    forbidden(
      await call('POST', '/sales/manual', {
        cookie: cookies.spv as string,
        body: { shiftId, items: [{ productId: newId(), qty: 1 }], reason: 'uji' },
      }),
    );
    forbidden(
      await call('POST', '/shifts/{id}/reopen', {
        cookie: cookies.ba as string,
        params: { id: shiftId },
        body: { reason: 'uji coba' },
      }),
    );
    forbidden(
      await call('PUT', '/shifts/{id}/counts', {
        cookie: cookies.spv as string,
        params: { id: shiftId },
        body: { kind: 'BUKA', counts: [{ productId: newId(), qty: 1 }], reason: 'uji' },
      }),
    );
    // another BA cannot see or void this sale
    expect(
      (
        await call('GET', '/sales/{id}', {
          cookie: cookies.otherBa as string,
          params: { id: saleId },
        })
      ).status,
    ).toBe(404);
    forbidden(
      await call('POST', '/sales/{id}/void', {
        cookie: cookies.otherBa as string,
        params: { id: saleId },
        body: { reason: 'bukan milik saya' },
      }),
      'VOID_NOT_ALLOWED',
    );
    expect(
      (
        await call('GET', '/shifts/{id}', {
          cookie: cookies.otherBa as string,
          params: { id: shiftId },
        })
      ).status,
    ).toBe(404);
  });

  it('accounts: an SPV manages BA accounts and nothing else', async () => {
    const make = (role: UserRole) => ({
      username: `x${newId().slice(0, 8)}`,
      fullName: 'Orang Uji',
      role,
      regionId: ba.regionId,
    });
    forbidden(
      await call('POST', '/users', { cookie: cookies.spv as string, body: make('MANAGER') }),
      'ROLE_NOT_ALLOWED',
    );
    forbidden(
      await call('POST', '/users', { cookie: cookies.spv as string, body: make('SPV') }),
      'ROLE_NOT_ALLOWED',
    );
    forbidden(await call('POST', '/users', { cookie: cookies.ba as string, body: make('BA') }));
    expect(
      (await call('POST', '/users', { cookie: cookies.spv as string, body: make('BA') })).status,
    ).toBe(201);

    // never touch a Manager or another SPV
    const otherManager = await makeUser(db, { role: 'MANAGER' });
    const otherSpv = await makeUser(db, { role: 'SPV' });
    for (const target of [otherManager, otherSpv, manager, spv]) {
      forbidden(
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv as string,
          params: { id: target.id },
          body: { fullName: 'Diubah' },
        }),
        'ROLE_NOT_ALLOWED',
      );
      forbidden(
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv as string,
          params: { id: target.id },
          body: { isActive: false },
        }),
        'ROLE_NOT_ALLOWED',
      );
      forbidden(
        await call('POST', '/users/{id}/reset-password', {
          cookie: cookies.spv as string,
          params: { id: target.id },
        }),
        'ROLE_NOT_ALLOWED',
      );
    }
    // never promote anybody
    for (const role of ['MANAGER', 'SPV']) {
      forbidden(
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv as string,
          params: { id: ba.id },
          body: { role },
        }),
        'ROLE_NOT_ALLOWED',
      );
      forbidden(
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv as string,
          params: { id: spv.id },
          body: { role },
        }),
        'ROLE_NOT_ALLOWED',
      );
    }
    // an SPV neither lists nor reads staff accounts
    const list = await call('GET', '/users', {
      cookie: cookies.spv as string,
      query: { limit: '100' },
    });
    expect(list.status).toBe(200);
    expect(list.body.items.every((u: { role: string }) => u.role === 'BA')).toBe(true);
    expect(
      (
        await call('GET', '/users/{id}', {
          cookie: cookies.spv as string,
          params: { id: manager.id },
        })
      ).status,
    ).toBe(404);
    forbidden(
      await call('POST', '/users/{id}/reset-2fa', {
        cookie: cookies.spv as string,
        params: { id: otherManager.id },
      }),
    );
    forbidden(
      await call('POST', '/users/import', {
        cookie: cookies.spv as string,
        body: { csv: 'username,full_name,region\nabc,Abc,R' },
      }),
    );
  });
});
