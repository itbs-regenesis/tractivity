import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog, baRegions, outlets, products, regions, users } from '../../src/server/db/schema';
import { seedProducts } from '../../src/server/seed/base';
import { call, configureApi, makeUser, PASSWORD, sessionCookie, signIn } from './api-helpers';
import { createRegion } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const manager = async () => sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));
const tag = () => Math.random().toString(36).slice(2, 8);

describe('regions and outlets', () => {
  it('a Manager creates, renames and deactivates; names are unique ignoring case', async () => {
    const cookie = await manager();
    const name = `Wilayah ${tag()}`;
    const created = await call('POST', '/regions', { cookie, body: { name } });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name, isActive: true, outletCount: 0, baCount: 0 });
    const clash = await call('POST', '/regions', { cookie, body: { name: name.toUpperCase() } });
    expect([clash.status, clash.body.details.field]).toEqual([409, 'name']);
    const renamed = await call('PATCH', '/regions/{id}', {
      cookie,
      params: { id: created.body.id },
      body: { name: `${name} Baru` },
    });
    expect(renamed.body.name).toBe(`${name} Baru`);
    const off = await call('PATCH', '/regions/{id}', {
      cookie,
      params: { id: created.body.id },
      body: { isActive: false },
    });
    expect(off.body.isActive).toBe(false);
    const active = await call('GET', '/regions', { cookie });
    expect(active.body.items.some((r: { id: string }) => r.id === created.body.id)).toBe(false);
    const all = await call('GET', '/regions', { cookie, query: { includeInactive: 'true' } });
    expect(all.body.items.some((r: { id: string }) => r.id === created.body.id)).toBe(true);
    expect(
      (
        await call('PATCH', '/regions/{id}', {
          cookie,
          params: { id: crypto.randomUUID() },
          body: { name: 'Tidak Ada' },
        })
      ).status,
    ).toBe(404);
  });

  it('outlets belong to a region, can have opening hours, and are searchable and pageable', async () => {
    const cookie = await manager();
    const region = await createRegion(db);
    const prefix = tag();
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/outlets', {
        cookie,
        body: {
          regionId: region.id,
          name: `Outlet ${prefix} ${i}`,
          city: i % 2 ? 'Bandung' : 'Jakarta',
          opensAt: '10:00',
          closesAt: '21:30',
        },
      });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({
        opensAt: '10:00',
        closesAt: '21:30',
        regionName: region.name,
      });
    }
    expect(
      (
        await call('POST', '/outlets', {
          cookie,
          body: { regionId: crypto.randomUUID(), name: `Outlet ${prefix} x`, city: 'Solo' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('POST', '/outlets', {
          cookie,
          body: { regionId: region.id, name: `OUTLET ${prefix} 0`, city: 'Solo' },
        })
      ).body.details.field,
    ).toBe('name');
    expect(
      (
        await call('POST', '/outlets', {
          cookie,
          body: {
            regionId: region.id,
            name: `Outlet ${prefix} jam`,
            city: 'Solo',
            opensAt: '25:00',
          },
        })
      ).status,
    ).toBe(400);

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 5; guard++) {
      const page = await call('GET', '/outlets', {
        cookie,
        query: { regionId: region.id, limit: '2', ...(cursor && { cursor }) },
      });
      seen.push(...page.body.items.map((o: { id: string }) => o.id));
      if (!page.body.nextCursor) break;
      cursor = page.body.nextCursor;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    const found = await call('GET', '/outlets', { cookie, query: { q: `${prefix} 3` } });
    expect(found.body.items).toHaveLength(1);

    const [target] = await db
      .select()
      .from(outlets)
      .where(eq(outlets.id, seen[0] as string));
    const edited = await call('PATCH', '/outlets/{id}', {
      cookie,
      params: { id: target?.id as string },
      body: { opensAt: null, closesAt: null, isActive: false },
    });
    expect(edited.body).toMatchObject({ opensAt: null, closesAt: null, isActive: false });
    expect(
      (await call('GET', '/outlets', { cookie, query: { regionId: region.id } })).body.items,
    ).toHaveLength(4);
  });

  it('imports regions and outlets from CSV, checking first without saving', async () => {
    const cookie = await manager();
    const a = `Wil ${tag()}`;
    const b = `Wil ${tag()}`;
    const dry = await call('POST', '/regions/import', {
      cookie,
      body: { csv: `name\n${a}\n${b}`, dryRun: true },
    });
    expect(dry.body).toMatchObject({ created: 2, updated: 0, issues: [] });
    expect((await db.select().from(regions).where(eq(regions.name, a))).length).toBe(0);
    const real = await call('POST', '/regions/import', {
      cookie,
      body: { csv: `name\n${a}\n${b}` },
    });
    expect(real.body.created).toBe(2);
    expect(
      (await call('POST', '/regions/import', { cookie, body: { csv: `name\n${a}` } })).body.created,
    ).toBe(0);

    const o = `Gerai ${tag()}`;
    const csv = `region;name;city;opens_at;closes_at\n${a};${o} 1;Jakarta;10:00;22:00\n${b};${o} 2;Depok;;`;
    const outletsRun = await call('POST', '/outlets/import', { cookie, body: { csv } });
    expect(outletsRun.body).toMatchObject({ created: 2, updated: 0, issues: [] });
    const update = await call('POST', '/outlets/import', {
      cookie,
      body: { csv: `region,name,city\n${b},${o} 1,Bekasi` },
    });
    expect(update.body).toMatchObject({ created: 0, updated: 1 });
    const [moved] = await db
      .select()
      .from(outlets)
      .where(eq(outlets.name, `${o} 1`));
    expect(moved?.city).toBe('Bekasi');

    const bad = await call('POST', '/outlets/import', {
      cookie,
      body: { csv: `region,name,city\nTidak Ada,${o} 3,Solo\n${a},,Solo` },
    });
    expect(bad.body.issues).toEqual([{ line: 3, field: 'nama_guardian', code: 'required' }]);
    const unknown = await call('POST', '/outlets/import', {
      cookie,
      body: { csv: `region,name,city\nTidak Ada,${o} 3,Solo` },
    });
    expect(unknown.body.issues).toEqual([{ line: 2, field: 'region', code: 'unknown_region' }]);
    expect(
      (
        await db
          .select()
          .from(outlets)
          .where(eq(outlets.name, `${o} 3`))
      ).length,
    ).toBe(0);
  });
});

describe('products', () => {
  it('the shipped seed loads 31 products and loading it again changes nothing', async () => {
    const first = await seedProducts(db);
    expect(first.issues).toEqual([]);
    const second = await seedProducts(db);
    expect([second.created, second.updated]).toEqual([0, 31]);
    const rows = await db.select().from(products).where(eq(products.range, 'BARIESUN'));
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.rrpIdr !== null && r.isActive)).toBe(true);
  });

  it('creates, edits, deactivates and imports; names are unique ignoring case', async () => {
    const cookie = await manager();
    const name = `Produk ${tag()}`;
    const created = await call('POST', '/products', {
      cookie,
      body: {
        range: 'UJI',
        name,
        channel: 'MEDICAL & RETAIL',
        rrpIdr: 125000,
        barcodeEan: '4006381333931',
      },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      range: 'UJI',
      channel: 'MEDICAL & RETAIL',
      rrpIdr: 125000,
      serialUnique: false,
      isActive: true,
    });
    expect(
      (
        await call('POST', '/products', {
          cookie,
          body: { range: 'UJI', name: name.toLowerCase(), channel: 'RETAIL' },
        })
      ).body.details.field,
    ).toBe('name');
    expect(
      (
        await call('POST', '/products', {
          cookie,
          body: { range: 'UJI', name: `${name} 2`, channel: 'RETAIL', barcodeEan: '4006381333931' },
        })
      ).body.details.field,
    ).toBe('barcodeEan');
    expect(
      (
        await call('POST', '/products', {
          cookie,
          body: { range: 'UJI', name: `${name} 3`, channel: 'GROSIR' },
        })
      ).status,
    ).toBe(400);
    const edited = await call('PATCH', '/products/{id}', {
      cookie,
      params: { id: created.body.id },
      body: { rrpIdr: null, isActive: false },
    });
    expect(edited.body).toMatchObject({ rrpIdr: null, isActive: false });
    const list = await call('GET', '/products', { cookie, query: { q: name } });
    expect(list.body.items).toHaveLength(0);
    expect(
      (await call('GET', '/products', { cookie, query: { q: name, includeInactive: 'true' } })).body
        .items,
    ).toHaveLength(1);
    expect((await call('GET', '/products/ranges', { cookie })).body.ranges).toContain('UJI');

    const csv = `range,name,channel,rrp_idr,is_active\nUJI,${name},RETAIL,99000,ya\nUJI,Baru ${tag()},RETAIL,50000,ya`;
    const run = await call('POST', '/products/import', { cookie, body: { csv } });
    expect(run.body).toMatchObject({ created: 1, updated: 1, issues: [] });
    const [again] = await db.select().from(products).where(eq(products.id, created.body.id));
    expect(again).toMatchObject({ rrpIdr: 99000, isActive: true }); // the same product, still the same id
    const dup = await call('POST', '/products/import', {
      cookie,
      body: { csv: `range,name,channel,barcode_ean\nUJI,Satu ${tag()},RETAIL,4006381333931` },
    });
    expect(dup.body.issues).toEqual([{ line: 2, field: 'barcode_ean', code: 'duplicate_barcode' }]);
  });
});

describe('importing BA accounts', () => {
  it('creates accounts with temporary passwords, assigns the region, and updates existing ones', async () => {
    const cookie = await manager();
    const region = await createRegion(db);
    const u = `imp${tag()}`;
    const csv = `username,full_name,region,email,phone\n${u}1,Siti Aminah,${region.name},${u}1@mail.id,0812\n${u}2,Budi Santoso,${region.name},,`;
    const dry = await call('POST', '/users/import', { cookie, body: { csv, dryRun: true } });
    expect(dry.body).toMatchObject({ created: 2, issues: [], credentials: [] });
    expect(
      (
        await db
          .select()
          .from(users)
          .where(eq(users.username, `${u}1`))
      ).length,
    ).toBe(0);

    const run = await call('POST', '/users/import', { cookie, body: { csv } });
    expect(run.body.created).toBe(2);
    expect(run.body.credentials).toHaveLength(2);
    const siti = run.body.credentials.find((c: { username: string }) => c.username === `${u}1`);
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.username, `${u}1`));
    expect(row).toMatchObject({ role: 'BA', email: `${u}1@mail.id`, mustChangePassword: true });
    expect(
      (
        await db
          .select()
          .from(baRegions)
          .where(eq(baRegions.baId, row?.id as string))
      )[0]?.regionId,
    ).toBe(region.id);
    const signedIn = await call('POST', '/auth/login', {
      body: { username: `${u}1`, password: siti.temporaryPassword },
    });
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.mustChangePassword).toBe(true);

    const second = await call('POST', '/users/import', {
      cookie,
      body: { csv: `username,full_name,region\n${u}1,Siti Aminah Putri,${region.name}` },
    });
    expect(second.body).toMatchObject({ created: 0, updated: 1, credentials: [] });
    expect(
      (
        await db
          .select()
          .from(users)
          .where(eq(users.username, `${u}1`))
      )[0]?.fullName,
    ).toBe('Siti Aminah Putri');

    const manager2 = await makeUser(db, { role: 'MANAGER' });
    const refused = await call('POST', '/users/import', {
      cookie,
      body: {
        csv: `username,full_name,region\n${manager2.username},Bukan BA,${region.name}\n${u}9,Wilayah Salah,Tidak Ada`,
      },
    });
    expect(refused.body.issues).toEqual([
      { line: 2, field: 'username', code: 'not_a_ba' },
      { line: 3, field: 'region', code: 'unknown_region' },
    ]);
    expect(
      (await db.select().from(users).where(eq(users.username, manager2.username)))[0]?.role,
    ).toBe('MANAGER');

    // the import is audited and holds no password
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, 'user.imported'));
    expect(audit.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit)).not.toContain(siti.temporaryPassword);
    void PASSWORD;
    void signIn;
  });
});

describe('settings', () => {
  it('shows defaults, saves changes, audits them and refuses bad values', async () => {
    const cookie = await manager();
    const initial = await call('GET', '/settings', { cookie });
    expect(initial.body).toMatchObject({
      status_red_below: 70,
      max_sale_item_qty: 50,
      hours_start: '08:00',
    });
    const changed = await call('PATCH', '/settings', {
      cookie,
      body: { max_sale_item_qty: 80, hours_start: '07:30' },
    });
    expect(changed.body).toMatchObject({ max_sale_item_qty: 80, hours_start: '07:30' });
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityType, 'setting'));
    expect(
      audit.some(
        (a) => a.entityId === 'max_sale_item_qty' && (a.after as { value: number }).value === 80,
      ),
    ).toBe(true);
    for (const body of [
      { max_sale_item_qty: 0 },
      { max_sale_item_qty: 'banyak' },
      { hours_end: '99:99' },
      { outlier_sd: 99 },
    ]) {
      expect(
        (await call('PATCH', '/settings', { cookie, body })).status,
        JSON.stringify(body),
      ).toBe(400);
    }
    await call('PATCH', '/settings', {
      cookie,
      body: { max_sale_item_qty: 50, hours_start: '08:00' },
    });
    expect((await call('GET', '/settings', { cookie })).body.max_sale_item_qty).toBe(50);
  });

  it('the audit log is readable by a Manager, newest first, with filters and paging', async () => {
    const cookie = await manager();
    const page = await call('GET', '/audit', { cookie, query: { limit: '5' } });
    expect(page.status).toBe(200);
    expect(page.body.items).toHaveLength(5);
    const times = page.body.items.map((i: { at: string }) => i.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect(page.body.nextCursor).not.toBeNull();
    const next = await call('GET', '/audit', {
      cookie,
      query: { limit: '5', cursor: page.body.nextCursor },
    });
    expect(
      next.body.items.every(
        (i: { id: string }) => !page.body.items.some((p: { id: string }) => p.id === i.id),
      ),
    ).toBe(true);
    const filtered = await call('GET', '/audit', {
      cookie,
      query: { action: 'auth.login_failed' },
    });
    expect(
      filtered.body.items.every((i: { action: string }) => i.action === 'auth.login_failed'),
    ).toBe(true);
    expect((await call('GET', '/audit', { cookie, query: { cursor: 'garbage' } })).status).toBe(
      400,
    );
  });
});
