import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog, sales, sessions, users } from '../../src/server/db/schema';
import { createSale } from '../../src/server/services/sales';
import { call, configureApi, freshIp, makeUser, PASSWORD, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  allCounts,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
  parkCatalog,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);
// work days are opened through the API with every active product counted (500 lines at most)
let restoreCatalog = async () => {};
beforeAll(async () => {
  restoreCatalog = await parkCatalog(db);
});
afterAll(() => restoreCatalog());

/** What a caller learns from a response, without anything that differs per request. */
const shape = (r: { status: number; body: { code?: string } | null }) => [r.status, r.body?.code];

let world: Awaited<ReturnType<typeof makeWorld>>;
async function makeWorld() {
  const region = await createRegion(db);
  const o1 = await createOutlet(db, region.id);
  const o2 = await createOutlet(db, region.id);
  const a = await createBa(db, region.id);
  const b = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  const otherSpv = await makeUser(db, { role: 'SPV' });
  const otherManager = await makeUser(db, { role: 'MANAGER' });
  await createProducts(db, 3);
  const ids = await activeProductIds(db);
  const shiftA = await open(db, a, o1.id);
  const shiftB = await open(db, b, o2.id);
  const productId = ids[0] as string;
  const saleA = await createSale(
    db,
    context(a.id),
    actorOf(a),
    { clientUuid: crypto.randomUUID(), items: [{ productId, qty: 1 }] },
    new Date(),
  );
  const saleB = await createSale(
    db,
    context(b.id),
    actorOf(b),
    { clientUuid: crypto.randomUUID(), items: [{ productId, qty: 2 }] },
    new Date(),
  );
  const cookies = {
    a: await sessionCookie(db, a),
    b: await sessionCookie(db, b),
    manager: await sessionCookie(db, manager),
    spv: await sessionCookie(db, spv),
  };
  return {
    region,
    o1,
    o2,
    a,
    b,
    manager,
    spv,
    otherSpv,
    otherManager,
    ids,
    productId,
    shiftA,
    shiftB,
    saleA,
    saleB,
    cookies,
  };
}
beforeAll(async () => {
  world = await makeWorld();
});

const missing = () => crypto.randomUUID();

describe('a DA cannot reach another DA', () => {
  it('reading another DA sale or work day looks the same as reading one that does not exist', async () => {
    const { cookies, saleB, shiftB } = world;
    const sale = await call('GET', '/sales/{id}', { cookie: cookies.a, params: { id: saleB.id } });
    const nothing = await call('GET', '/sales/{id}', {
      cookie: cookies.a,
      params: { id: missing() },
    });
    expect(sale.status).toBeGreaterThanOrEqual(403);
    expect(sale.status).toBeLessThanOrEqual(404);
    expect(shape(sale)).toEqual(shape(nothing));
    expect(JSON.stringify(sale.body)).not.toContain(saleB.id);

    const shift = await call('GET', '/shifts/{id}', {
      cookie: cookies.a,
      params: { id: shiftB.id },
    });
    const noShift = await call('GET', '/shifts/{id}', {
      cookie: cookies.a,
      params: { id: missing() },
    });
    expect(shape(shift)).toEqual(shape(noShift));
    expect(shift.status).toBeLessThanOrEqual(404);
  });

  it('cannot void, count or close another DA work day, and nothing changes', async () => {
    const { cookies, saleB, shiftB, productId } = world;
    const void_ = await call('POST', '/sales/{id}/void', {
      cookie: cookies.a,
      params: { id: saleB.id },
      body: { reason: 'bukan milik saya' },
    });
    expect(void_.status).toBeGreaterThanOrEqual(403);
    expect(void_.status).toBeLessThanOrEqual(404);
    const [row] = await db.select().from(sales).where(eq(sales.id, saleB.id));
    expect(row?.voidedAt).toBeNull();

    const counts = await call('PUT', '/shifts/{id}/counts', {
      cookie: cookies.a,
      params: { id: shiftB.id },
      body: { kind: 'BUKA', counts: [{ productId, qty: 99 }] },
    });
    expect([403, 404, 422]).toContain(counts.status);
    expect(counts.status).not.toBe(200);

    const close = await call('POST', '/shifts/close', {
      cookie: cookies.a,
      body: { shiftId: shiftB.id, counts: [{ productId, qty: 1 }] },
    });
    expect(close.status).not.toBe(200);
  });

  it('every list holds only own records', async () => {
    const { cookies, a, saleA, saleB } = world;
    const list = await call('GET', '/sales', { cookie: cookies.a });
    expect(list.status).toBe(200);
    const ids = list.body.items.map((s: { id: string }) => s.id);
    expect(ids).toContain(saleA.id);
    expect(ids).not.toContain(saleB.id);
    for (const s of list.body.items) expect(s.baId).toBe(a.id);

    // asking for somebody else through a filter does not widen it
    const filtered = await call('GET', '/sales', {
      cookie: cookies.a,
      query: { baId: world.b.id },
    });
    for (const s of filtered.body?.items ?? []) expect(s.baId).toBe(a.id);

    const history = await call('GET', '/history', { cookie: cookies.a });
    expect(history.status).toBe(200);
    expect(JSON.stringify(history.body)).not.toContain(world.b.username);
  });
});

describe('a supervisor cannot touch a Manager or another supervisor', () => {
  it('cannot change, switch off, reset or promote them', async () => {
    const { cookies, manager, otherSpv } = world;
    for (const target of [manager, otherSpv]) {
      const attempts = [
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv,
          params: { id: target.id },
          body: { fullName: 'Diubah SPV' },
        }),
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv,
          params: { id: target.id },
          body: { isActive: false },
        }),
        await call('PATCH', '/users/{id}', {
          cookie: cookies.spv,
          params: { id: target.id },
          body: { role: 'MANAGER' },
        }),
        await call('POST', '/users/{id}/reset-password', {
          cookie: cookies.spv,
          params: { id: target.id },
        }),
      ];
      for (const response of attempts) {
        expect(response.status, JSON.stringify(response.body)).toBeGreaterThanOrEqual(403);
        expect(response.status).toBeLessThanOrEqual(404);
      }
      const [after] = await db.select().from(users).where(eq(users.id, target.id));
      expect(after?.isActive).toBe(true);
      expect(after?.role).toBe(target.role);
      expect(after?.fullName).not.toBe('Diubah SPV');
    }
  });

  it('cannot promote a DA, create a Manager or SPV, or promote themselves', async () => {
    const { cookies, a, spv } = world;
    const promote = await call('PATCH', '/users/{id}', {
      cookie: cookies.spv,
      params: { id: a.id },
      body: { role: 'SPV' },
    });
    expect([403, 404, 422]).toContain(promote.status);
    const create = await call('POST', '/users', {
      cookie: cookies.spv,
      body: { username: `x${Date.now() % 100000}`, fullName: 'Calon Manager', role: 'MANAGER' },
    });
    expect([403, 404, 422]).toContain(create.status);
    const self = await call('PATCH', '/users/{id}', {
      cookie: cookies.spv,
      params: { id: spv.id },
      body: { role: 'MANAGER' },
    });
    expect([403, 404, 422]).toContain(self.status);
    const [mine] = await db.select().from(users).where(eq(users.id, spv.id));
    expect(mine?.role).toBe('SPV');
  });
});

describe('mass assignment: a field the form does not have is refused', () => {
  it('on sign in, accounts, sales and settings', async () => {
    const { cookies, a, productId } = world;
    const attempts = [
      await call('POST', '/auth/login', {
        body: { username: 'x', password: 'y', role: 'MANAGER' },
        ip: freshIp(),
      }),
      await call('PATCH', '/users/{id}', {
        cookie: cookies.manager,
        params: { id: a.id },
        body: { fullName: 'Nama Baru', passwordHash: 'x', totpEnabledAt: null, id: missing() },
      }),
      await call('POST', '/sales', {
        cookie: cookies.a,
        body: {
          clientUuid: crypto.randomUUID(),
          items: [{ productId, qty: 1, price: 1 }],
          baId: world.b.id,
          serverTime: '2020-01-01T00:00:00Z',
          occurredAt: '2020-01-01T00:00:00Z',
        },
      }),
      await call('PATCH', '/settings', {
        cookie: cookies.manager,
        body: { max_stock_qty: 5000, nonsense: 1 },
      }),
    ];
    for (const response of attempts) {
      expect(response.status, JSON.stringify(response.body)).toBe(400);
      expect(response.body.code).toBe('VALIDATION_FAILED');
    }
    // nothing was applied, not even the valid part
    const [row] = await db.select().from(users).where(eq(users.id, a.id));
    expect(row?.fullName).not.toBe('Nama Baru');
    const sold = await db.select().from(sales).where(eq(sales.baId, world.b.id));
    expect(sold.every((s) => s.serverTime.getFullYear() > 2020)).toBe(true);
  });

  it('names the field and not the value', async () => {
    const response = await call('POST', '/sales', {
      cookie: world.cookies.a,
      body: {
        clientUuid: crypto.randomUUID(),
        items: [{ productId: world.productId, qty: 1 }],
        rahasia: 'nilai-rahasia',
      },
    });
    expect(JSON.stringify(response.body)).toContain('rahasia');
    expect(JSON.stringify(response.body)).not.toContain('nilai-rahasia');
  });
});

describe('sessions', () => {
  it('a NUL character in any text is refused as invalid input, not a server error', async () => {
    const nul = String.fromCharCode(0);
    const login = await call('POST', '/auth/login', {
      body: { username: `ab${nul}cd`, password: 'x' },
      ip: freshIp(),
    });
    expect(login.status).toBe(400);
    const user = await makeUser(db, { role: 'MANAGER' });
    const query = await call('GET', '/users', {
      cookie: await sessionCookie(db, user),
      query: { q: `a${nul}b` },
    });
    expect(query.status).toBe(400);
  });

  it('every sign in gets a new token and a cookie the browser sent is not adopted', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const first = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
      ip: freshIp(),
    });
    const second = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
      ip: freshIp(),
      headers: { cookie: 'tractivity_session=tokenyangdipasangpenyerang' },
    });
    expect(first.cookie).toBeTruthy();
    expect(second.cookie).toBeTruthy();
    expect(second.cookie).not.toBe(first.cookie);
    expect(second.cookie).not.toContain('tokenyangdipasangpenyerang');
  });

  it('the token stored is a hash, never the token', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const login = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
      ip: freshIp(),
    });
    const token = (login.cookie as string).split('=')[1] as string;
    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('logging out ends the session on the server, so the old cookie is dead', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, user);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(200);
    expect((await call('POST', '/auth/logout', { cookie })).status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });

  it('a switched off account loses its sessions at once', async () => {
    const user = await createBa(db, world.region.id);
    const cookie = await sessionCookie(db, user);
    const patched = await call('PATCH', '/users/{id}', {
      cookie: world.cookies.manager,
      params: { id: user.id },
      body: { isActive: false },
    });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });
});

describe('the same request sent twice at once', () => {
  it('records one sale, and answers every copy with that sale', async () => {
    const ba = await createBa(db, world.region.id);
    const outlet = await createOutlet(db, world.region.id);
    await open(db, ba, outlet.id);
    const cookie = await sessionCookie(db, ba);
    const clientUuid = crypto.randomUUID();
    const body = { clientUuid, items: [{ productId: world.productId, qty: 1 }] };
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => call('POST', '/sales', { cookie, body })),
    );
    for (const r of responses) expect([200, 201]).toContain(r.status);
    expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
    const rows = await db.select().from(sales).where(eq(sales.clientUuid, clientUuid));
    expect(rows).toHaveLength(1);
  });

  it('opens the work day once when the tap is doubled', async () => {
    const ba = await createBa(db, world.region.id);
    const outlet = await createOutlet(db, world.region.id);
    const cookie = await sessionCookie(db, ba);
    // the products that are active NOW: other test files add products to the shared catalog while this
    // one runs, so when every tap is refused for an incomplete count the batch is sent again, fresh
    let responses: Awaited<ReturnType<typeof call>>[] = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      const counts = await allCounts(db, 3);
      const body = { clientUuid: crypto.randomUUID(), outletId: outlet.id, counts };
      responses = await Promise.all(
        Array.from({ length: 6 }, () => call('POST', '/shifts/open', { cookie, body })),
      );
      if (!responses.every((r) => r.body?.code === 'VALIDATION_FAILED')) break;
    }
    for (const r of responses) expect([200, 201]).toContain(r.status);
    expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
  });
});

describe('limits on what is asked for', () => {
  it('a page size above the maximum is refused or cut down, never honoured', async () => {
    for (const path of ['/sales', '/audit', '/users', '/anomalies']) {
      const cookie = world.cookies.manager;
      const response = await call('GET', path, { cookie, query: { limit: '100000' } });
      if (response.status === 200) {
        expect(response.body.items.length).toBeLessThanOrEqual(200);
      } else {
        expect(response.status).toBe(400);
      }
    }
  });

  it('a body above the size limit is refused before it is parsed', async () => {
    const huge = JSON.stringify({ clientUuid: crypto.randomUUID(), pad: 'x'.repeat(2_000_000) });
    const response = await call('POST', '/sales', { cookie: world.cookies.a, body: huge });
    expect(response.status).toBe(400);
  });

  it('a malformed id in the path is a clean client error, not a server error', async () => {
    const response = await call('GET', '/sales/{id}', {
      cookie: world.cookies.a,
      params: { id: "1'; DROP TABLE sales;--" },
    });
    expect([400, 404]).toContain(response.status);
  });
});

describe('errors do not leak internals', () => {
  it('no stack, SQL, table or path in any error body', async () => {
    const bad = [
      await call('POST', '/sales', { cookie: world.cookies.a, body: '{not json' }),
      await call('POST', '/sales', { cookie: world.cookies.a, body: { items: 'x' } }),
      await call('GET', '/sales/{id}', { cookie: world.cookies.a, params: { id: missing() } }),
      await call('POST', '/sales', {
        cookie: world.cookies.a,
        body: {
          clientUuid: crypto.randomUUID(),
          items: [{ productId: missing(), qty: 1 }],
        },
      }),
      await call('POST', '/auth/login', {
        body: { username: "' OR 1=1 --", password: 'x' },
        ip: freshIp(),
      }),
    ];
    for (const response of bad) {
      const text = JSON.stringify(response.body);
      expect(text).not.toMatch(
        /\bat\s+\S+\s+\(|node_modules|\.ts:\d+|postgres|SELECT |INSERT |violates|constraint|drizzle/i,
      );
      expect(response.body.requestId).toBeTruthy();
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('sign in does not tell people apart', () => {
  const median = (values: number[]) =>
    [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)] as number;

  it('an unknown name, a wrong password and a switched off account answer the same', async () => {
    const real = await makeUser(db, { role: 'BA' });
    const off = await makeUser(db, { role: 'BA', isActive: false });
    const answers = [
      await call('POST', '/auth/login', {
        body: { username: `tidak-ada-${Date.now()}`, password: PASSWORD },
        ip: freshIp(),
      }),
      await call('POST', '/auth/login', {
        body: { username: real.username, password: 'Salah-Sandi-99' },
        ip: freshIp(),
      }),
      await call('POST', '/auth/login', {
        body: { username: off.username, password: PASSWORD },
        ip: freshIp(),
      }),
    ];
    const first = answers[0] as (typeof answers)[number];
    for (const r of answers) {
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('INVALID_CREDENTIALS');
      expect(r.body.message).toBe(first.body.message);
      expect(Object.keys(r.body).sort()).toEqual(Object.keys(first.body).sort());
      expect(r.setCookies).toHaveLength(0);
    }
  });

  it('takes about as long for a name that does not exist as for a wrong password', async () => {
    const real = await makeUser(db, { role: 'BA' });
    const time = async (username: string) => {
      const started = performance.now();
      await call('POST', '/auth/login', {
        body: { username, password: 'Salah-Sandi-99' },
        ip: freshIp(),
      });
      return performance.now() - started;
    };
    await time(real.username); // warm up
    const unknown: number[] = [];
    const known: number[] = [];
    for (let i = 0; i < 7; i++) {
      unknown.push(await time(`tidak-ada-${i}-${Date.now()}`));
      known.push(await time(real.username));
      // keep the name from locking: a success clears the slate
      await call('POST', '/auth/login', {
        body: { username: real.username, password: PASSWORD },
        ip: freshIp(),
      });
    }
    const ratio = median(unknown) / median(known);
    expect(ratio, `unknown ${median(unknown)} ms, known ${median(known)} ms`).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
  });
});

describe('audit trail of security events', () => {
  it('failed sign ins and refused actions leave records without secrets', async () => {
    const user = await makeUser(db, { role: 'BA' });
    await call('POST', '/auth/login', {
      body: { username: user.username, password: 'Kata-Sandi-Rahasia-1' },
      ip: freshIp(),
    });
    const rows = await db.select().from(auditLog).where(eq(auditLog.action, 'auth.login_failed'));
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain('Kata-Sandi-Rahasia-1');
  });
});

describe('sign in lock by address', () => {
  const wrong = (username: string, ip: string, forged?: string) =>
    call('POST', '/auth/login', {
      body: { username, password: 'Salah-Sandi-99' },
      // the proxy's own entry is last; anything before it is whatever the client wrote
      headers: { 'x-forwarded-for': forged ? `${forged}, ${ip}` : ip },
    });

  it('a forged first entry does not shake off the lock, and does not lock somebody else', async () => {
    const attacker = '198.51.100.77';
    for (let i = 0; i < 10; i++) {
      const response = await wrong(`sapu-${i}-${Date.now()}`, attacker, `203.0.113.${i + 1}`);
      expect(response.status).toBe(401);
    }
    const real = await makeUser(db, { role: 'BA' });
    const blocked = await call('POST', '/auth/login', {
      body: { username: real.username, password: PASSWORD },
      headers: { 'x-forwarded-for': `203.0.113.200, ${attacker}` },
    });
    expect([blocked.status, blocked.body.code]).toEqual([429, 'ACCOUNT_LOCKED']);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);

    // pretending to come from somewhere else in the first entry changes nothing, and a different
    // real address is not affected by the attacker's lock
    const fine = await call('POST', '/auth/login', {
      body: { username: real.username, password: PASSWORD },
      headers: { 'x-forwarded-for': `${attacker}, ${freshIp()}` },
    });
    expect(fine.status).toBe(200);
  });

  it('colleagues behind one address who mistype do not lock each other out', async () => {
    const office = '192.0.2.50';
    const people = await Promise.all(Array.from({ length: 4 }, () => makeUser(db, { role: 'BA' })));
    for (const person of people) {
      for (let i = 0; i < 2; i++) expect((await wrong(person.username, office)).status).toBe(401);
    }
    for (const person of people) {
      const ok = await call('POST', '/auth/login', {
        body: { username: person.username, password: PASSWORD },
        headers: { 'x-forwarded-for': office },
      });
      expect(ok.status).toBe(200);
    }
  });

  it('one person guessing one account is stopped by that account, not by the address', async () => {
    const victim = await makeUser(db, { role: 'BA' });
    const guesser = '192.0.2.99';
    for (let i = 0; i < 5; i++) await wrong(victim.username, guesser);
    const locked = await wrong(victim.username, guesser);
    expect(locked.status).toBe(429);
    // the same address can still sign in as somebody else
    const other = await makeUser(db, { role: 'BA' });
    const ok = await call('POST', '/auth/login', {
      body: { username: other.username, password: PASSWORD },
      headers: { 'x-forwarded-for': guesser },
    });
    expect(ok.status).toBe(200);
  });
});

describe('dates that do not exist never reach the database', () => {
  // found by Schemathesis: "0000-00-00" passed the pattern and ended as a 500 inside PostgreSQL
  const BAD = [
    '0000-00-00',
    '2026-02-30',
    '2026-13-01',
    '1999-12-31',
    '2100-01-01',
    '9999-12-31',
    '2026-1-1',
  ];

  it('on every route that takes a day, as a query or in the body, the answer is 400', async () => {
    const { cookies, a, productId } = world;
    for (const day of BAD) {
      const attempts = [
        call('GET', '/analytics/overview', {
          cookie: cookies.manager,
          query: { from: day, to: day },
        }),
        call('GET', '/analytics/ba-ranking', {
          cookie: cookies.manager,
          query: { from: '2026-01-01', to: day },
        }),
        call('GET', '/sales', { cookie: cookies.manager, query: { from: day } }),
        call('GET', '/shifts', { cookie: cookies.manager, query: { from: day, to: day } }),
        call('GET', '/non-working', { cookie: cookies.manager, query: { from: day, to: day } }),
        call('GET', '/attainment', {
          cookie: cookies.manager,
          query: { period: 'DAILY', date: day },
        }),
        call('GET', '/exports/{kind}', {
          cookie: cookies.manager,
          params: { kind: 'ranking-ba' },
          query: { from: day, to: day },
        }),
        call('POST', '/non-working', {
          cookie: cookies.manager,
          body: { baIds: [a.id], from: day, to: day, reason: 'uji tanggal' },
        }),
        call('POST', '/kpis', {
          cookie: cookies.manager,
          body: { name: `uji ${day}`, metric: 'unit_terjual', period: 'DAILY', validFrom: day },
        }),
      ];
      for (const response of await Promise.all(attempts)) {
        expect(response.status, `${day}: ${JSON.stringify(response.body)}`).toBeLessThan(500);
        expect(response.status).not.toBe(200);
        expect(response.status).not.toBe(201);
      }
    }
    expect(productId).toBeTruthy();
  });

  it('a month that does not exist is refused too', async () => {
    for (const month of ['0000-00', '2026-13', '1999-12', '2026-1']) {
      const response = await call('GET', '/guardian/reconciliation', {
        cookie: world.cookies.manager,
        query: { month },
      });
      expect(response.status, month).toBe(400);
    }
  });

  it('a real day still works', async () => {
    const ok = await call('GET', '/analytics/overview', {
      cookie: world.cookies.manager,
      query: { from: '2026-02-01', to: '2026-02-28' },
    });
    expect(ok.status).toBe(200);
    const leap = await call('GET', '/analytics/overview', {
      cookie: world.cookies.manager,
      query: { from: '2028-02-29', to: '2028-02-29' },
    });
    expect(leap.status).toBe(200);
  });
});
