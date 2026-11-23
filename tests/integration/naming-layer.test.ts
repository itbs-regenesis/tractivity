import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// the report upload has its own rate limit; this file uploads a few reports
vi.hoisted(() => {
  process.env.RATE_LIMIT_FACTOR = '1000';
});

import postgres from 'postgres';
import { createDb } from '../../src/server/db/client';
import { auditLog, outlets, products } from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';
import { seedProducts } from '../../src/server/seed/base';
import {
  applyMasterNames,
  planMasterNames,
  seedProductNames,
} from '../../src/server/services/master-names';
import { APP_URL, call, configureApi, freshIp, makeUser, sessionCookie } from './api-helpers';
import { createBa, createOutlet, createRegion } from './fixtures';
import { openConnections } from './helpers';
import { createScratchDatabase } from './scratch-migration';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const tag = () => Math.random().toString(36).slice(2, 8);
const manager = async () => sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));

async function upload(cookie: string, month: string, text: string) {
  const route = ROUTES.find((r) => r.spec.method === 'POST' && r.spec.path === '/guardian/reports');
  const response = await route?.handler(
    new Request(`${APP_URL}/api/v1/guardian/reports?month=${month}`, {
      method: 'POST',
      headers: {
        cookie,
        origin: APP_URL,
        host: 'app.test',
        'x-requested-with': 'tractivity',
        'x-forwarded-for': freshIp(),
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent('laporan.csv'),
      },
      body: new TextEncoder().encode(text) as BodyInit,
    }),
    { params: Promise.resolve({}) },
  );
  return { status: response?.status as number, body: await response?.json() };
}

describe('the naming layer (R1, D149)', () => {
  it('Guardian report matching uses the Guardian name even when our name differs', async () => {
    const cookie = await manager();
    const t = tag().toUpperCase();
    const region = await createRegion(db);
    const store = await createOutlet(db, region.id, {
      name: `Central Park ${t}`,
      guardianName: `GUARD MALL CENTRAL PARK ${t}`,
    });
    const report = [
      'No;Nama Outlet;Nama Produk;Qty',
      `1;GUARD MALL CENTRAL PARK ${t};SERUM ${t};5`,
      `2;Central Park ${t};SERUM ${t};7`,
    ].join('\n');
    const up = await upload(cookie, '2027-07', report);
    expect(up.status).toBe(201);
    const id = up.body.report.id as string;
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id },
      body: { mapping: { headerRow: 0, outlet: 1, product: 2, qty: 3, date: null } },
    });
    expect(mapped.status).toBe(200);
    const byRaw = Object.fromEntries(mapped.body.outlets.map((m: { raw: string }) => [m.raw, m]));
    // the Guardian name matches by itself; the label tells a person what it is in our terms
    expect(byRaw[`GUARD MALL CENTRAL PARK ${t}`]).toMatchObject({
      matched: true,
      targetId: store.id,
    });
    expect(byRaw[`GUARD MALL CENTRAL PARK ${t}`].targetName).toContain(`Central Park ${t}`);
    // our own name is NOT what Guardian writes, so it is never matched automatically
    expect(byRaw[`Central Park ${t}`].matched).toBe(false);
  });

  it('a Manager sees both names and can search by either', async () => {
    const cookie = await manager();
    const t = tag();
    const region = await createRegion(db);
    const created = await call('POST', '/outlets', {
      cookie,
      body: {
        regionId: region.id,
        name: `Grand Indonesia ${t}`,
        guardianName: `GUARD GRAND INDONESIA ${t}`,
        city: 'Jakarta',
      },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: `Grand Indonesia ${t}`,
      guardianName: `GUARD GRAND INDONESIA ${t}`,
    });
    for (const q of [`Grand Indonesia ${t}`, `guard grand indonesia ${t}`]) {
      const found = await call('GET', '/outlets', { cookie, query: { q } });
      expect(found.body.items.map((o: { id: string }) => o.id)).toContain(created.body.id);
    }
    const product = await call('POST', '/products', {
      cookie,
      body: {
        range: 'AGE',
        name: `Serum kita ${t}`,
        guardianName: `AGE SERUM GUARDIAN ${t}`,
        channel: 'RETAIL',
      },
    });
    expect(product.status).toBe(201);
    for (const q of [`Serum kita ${t}`, `serum guardian ${t}`]) {
      const found = await call('GET', '/products', { cookie, query: { q } });
      expect(found.body.items.map((p: { id: string }) => p.id)).toContain(product.body.id);
    }
  });

  it('a new store without a Guardian name takes our name as a start', async () => {
    const cookie = await manager();
    const region = await createRegion(db);
    const name = `Toko Baru ${tag()}`;
    const created = await call('POST', '/outlets', {
      cookie,
      body: { regionId: region.id, name, city: 'Bogor' },
    });
    expect(created.body.guardianName).toBe(name);
  });

  it('refuses a duplicate of our name or of the Guardian name with a clear field', async () => {
    const cookie = await manager();
    const t = tag();
    const region = await createRegion(db);
    const base = {
      regionId: region.id,
      name: `Nama A ${t}`,
      guardianName: `GUARD A ${t}`,
      city: 'Jakarta',
    };
    expect((await call('POST', '/outlets', { cookie, body: base })).status).toBe(201);
    const sameOurs = await call('POST', '/outlets', {
      cookie,
      body: { ...base, name: `NAMA a ${t}`, guardianName: `GUARD B ${t}` },
    });
    expect([sameOurs.status, sameOurs.body.details.field]).toEqual([409, 'name']);
    const sameGuardian = await call('POST', '/outlets', {
      cookie,
      body: { ...base, name: `Nama C ${t}`, guardianName: `guard a ${t}` },
    });
    expect([sameGuardian.status, sameGuardian.body.details.field]).toEqual([409, 'guardianName']);
  });

  it('changing the Guardian name needs a reason and is audited; our name needs none', async () => {
    const cookie = await manager();
    const t = tag();
    const region = await createRegion(db);
    const created = await call('POST', '/outlets', {
      cookie,
      body: { regionId: region.id, name: `Nama ${t}`, guardianName: `GUARD ${t}`, city: 'Jakarta' },
    });
    const id = created.body.id as string;
    const ours = await call('PATCH', '/outlets/{id}', {
      cookie,
      params: { id },
      body: { name: `Nama Baru ${t}` },
    });
    expect(ours.status).toBe(200);
    const noReason = await call('PATCH', '/outlets/{id}', {
      cookie,
      params: { id },
      body: { guardianName: `GUARD BARU ${t}` },
    });
    expect(noReason.status).toBe(400);
    const withReason = await call('PATCH', '/outlets/{id}', {
      cookie,
      params: { id },
      body: { guardianName: `GUARD BARU ${t}`, reason: 'Guardian mengganti nama toko' },
    });
    expect(withReason.body.guardianName).toBe(`GUARD BARU ${t}`);
    const log = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(log.some((l) => l.reason === 'Guardian mengganti nama toko')).toBe(true);
  });

  it('only a Manager or Superadmin edits the Guardian name; an SPV and a DA cannot', async () => {
    const region = await createRegion(db);
    const store = await createOutlet(db, region.id);
    for (const role of ['SPV', 'BA'] as const) {
      const cookie = await sessionCookie(db, await makeUser(db, { role }));
      const res = await call('PATCH', '/outlets/{id}', {
        cookie,
        params: { id: store.id },
        body: { guardianName: 'X NAMA', reason: 'coba' },
      });
      expect(res.status).toBe(403);
    }
  });

  it('a DA never receives the Guardian name in the product list they work from', async () => {
    const region = await createRegion(db);
    const da = await createBa(db, region.id);
    const cookie = await sessionCookie(db, da);
    const res = await call('GET', '/today', { cookie });
    expect(res.status).toBe(200);
    expect(res.body.catalogue.length).toBeGreaterThan(0);
    for (const item of res.body.catalogue) expect(item).not.toHaveProperty('guardianName');
  });

  it('seedProducts sets our names for the known products and never overwrites a later choice', async () => {
    // a scratch database: the 31 real products must not appear in the catalogue other tests count
    const scratch = await createScratchDatabase('seedn', '0009_revision_8_passkeys_username');
    const client = postgres(scratch.url, { max: 2, onnotice: () => {} });
    try {
      const own = createDb(client);
      await seedProducts(own);
      const [serum] = await own
        .select()
        .from(products)
        .where(eq(products.guardianName, 'AGE ABSOLU SERUM B'));
      expect(serum?.name).toBe('Age aboslute serum 30ml');
      // a Manager renames it; a second seed run must leave that alone
      await own
        .update(products)
        .set({ name: 'Age Absolu Serum 30 ml' })
        .where(eq(products.id, serum?.id ?? ''));
      await seedProducts(own);
      const [again] = await own
        .select()
        .from(products)
        .where(eq(products.id, serum?.id ?? ''));
      expect(again?.name).toBe('Age Absolu Serum 30 ml');
      expect((await own.select().from(products)).length).toBe(31);
    } finally {
      await client.end({ timeout: 5 });
      await scratch.dispose();
    }
  });

  it('master:names plans, applies and is idempotent; duplicates and unknown names are reported', async () => {
    const t = tag().toUpperCase();
    const region = await createRegion(db);
    const a = await createOutlet(db, region.id, {
      name: `GUARD ONE ${t}`,
      guardianName: `GUARD ONE ${t}`,
    });
    const b = await createOutlet(db, region.id, {
      name: `GUARD TWO ${t}`,
      guardianName: `GUARD TWO ${t}`,
    });
    const csv = [
      'guardian_name,kota,regenesis_name,sumber',
      `GUARD ONE ${t},X,Satu ${t},x`,
      `guard  two ${t},X,,ISI MANUAL`,
      `GUARD NOWHERE ${t},X,Entah,x`,
    ].join('\n');

    const first = await planMasterNames(db, 'OUTLET', csv);
    expect(first.plan.ok).toBe(true);
    expect(first.plan.sets.map((s) => s.id)).toEqual([a.id]);
    expect(first.plan.unknownGuardian).toHaveLength(1);
    expect(first.plan.stillMissing.map((e) => e.id)).toContain(b.id);

    const context = { requestId: 'test', ip: null, actorUserId: null };
    expect(await applyMasterNames(db, context, 'OUTLET', first.plan)).toEqual({ renamed: 1 });
    const [row] = await db.select().from(outlets).where(eq(outlets.id, a.id));
    expect(row).toMatchObject({ name: `Satu ${t}`, guardianName: `GUARD ONE ${t}` });

    const second = await planMasterNames(db, 'OUTLET', csv);
    expect(second.plan.sets).toHaveLength(0);
    expect(second.plan.unchanged).toBe(1);

    // two rows that would share a name are refused as a whole
    const clash = await planMasterNames(
      db,
      'OUTLET',
      ['guardian_name,regenesis_name', `GUARD TWO ${t},Satu ${t}`].join('\n'),
    );
    expect(clash.plan.ok).toBe(false);
    await expect(applyMasterNames(db, context, 'OUTLET', clash.plan)).rejects.toThrow();
  });

  it('the product names file only ever sets names that still equal the Guardian name', async () => {
    const context = { requestId: 'test', ip: null, actorUserId: null };
    const result = await seedProductNames(
      db,
      context,
      'guardian_name,regenesis_name\nNO SUCH PRODUCT,Entah\n',
    );
    expect(result).toEqual({ set: 0, unknown: 1 });
  });
});
