import { readFileSync } from 'node:fs';
import { eq, like } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ean13CheckDigit } from '../../src/domain/ean13';
import { auditLog, products } from '../../src/server/db/schema';
import { call, configureApi, makeUser, PASSWORD, signIn } from './api-helpers';
import { createOutlet, createProduct, openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

let spv: string;
beforeAll(async () => {
  spv = await signIn(await makeUser(db, { role: 'spv' }));
});

const stamp = () => Date.now().toString(36).toUpperCase();
const ean = (seed: number) => {
  const first12 = `8998${String(seed).padStart(8, '0')}`;
  return `${first12}${ean13CheckDigit(first12)}`;
};

describe('products', () => {
  it('creates, edits and deactivates a product; the SKU code never changes', async () => {
    const sku = `PRD-${stamp()}`;
    const made = await call('POST', '/products', {
      cookie: spv,
      body: {
        skuCode: sku.toLowerCase(),
        name: ' Gel Uji ',
        category: 'Uji',
        basePrice: 125000,
        barcode: ean(1),
      },
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      skuCode: sku,
      name: 'Gel Uji',
      basePrice: 125000,
      isActive: true,
      variantSize: null,
    });

    const edited = await call('PATCH', '/products/{id}', {
      cookie: spv,
      params: { id: made.body.id },
      body: { basePrice: 130000, isActive: false, skuCode: 'HACK' },
    });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ skuCode: sku, basePrice: 130000, isActive: false });
  });

  it('refuses duplicates with the offending field, and bad values', async () => {
    const sku = `DUP-${stamp()}`;
    const barcode = ean(2);
    await call('POST', '/products', {
      cookie: spv,
      body: { skuCode: sku, name: 'A', category: 'Uji', basePrice: 1000, barcode },
    });
    const sameSku = await call('POST', '/products', {
      cookie: spv,
      body: { skuCode: sku, name: 'B', category: 'Uji', basePrice: 1000 },
    });
    expect([sameSku.status, sameSku.body.code, sameSku.body.details.field]).toEqual([
      409,
      'CONFLICT',
      'skuCode',
    ]);
    const sameBarcode = await call('POST', '/products', {
      cookie: spv,
      body: { skuCode: `${sku}-2`, name: 'B', category: 'Uji', basePrice: 1000, barcode },
    });
    expect([sameBarcode.status, sameBarcode.body.details.field]).toEqual([409, 'barcode']);

    for (const body of [
      { skuCode: `${sku}-3`, name: 'B', category: 'Uji', basePrice: -1 },
      { skuCode: `${sku}-3`, name: 'B', category: 'Uji', basePrice: 10.5 },
      { skuCode: `${sku}-3`, name: 'B', category: 'Uji', basePrice: 1000, barcode: 'abc' },
      { skuCode: 'x', name: 'B', category: 'Uji', basePrice: 1000 },
    ]) {
      expect(
        (await call('POST', '/products', { cookie: spv, body })).status,
        JSON.stringify(body),
      ).toBe(400);
    }
    const noop = await call('PATCH', '/products/{id}', {
      cookie: spv,
      params: {
        id: (await call('GET', '/products', { cookie: spv, query: { q: sku } })).body.items[0].id,
      },
      body: {},
    });
    expect(noop.status).toBe(400);
  });

  it('returns 404 for an unknown product', async () => {
    const r = await call('PATCH', '/products/{id}', {
      cookie: spv,
      params: { id: '0192a000-0000-7000-8000-0000000000aa' },
      body: { name: 'x' },
    });
    expect(r.status).toBe(404);
  });

  it('paginates in stable order without skipping or repeating', async () => {
    const prefix = `PGN${stamp()}`;
    for (let i = 1; i <= 7; i++) {
      await call('POST', '/products', {
        cookie: spv,
        body: {
          skuCode: `${prefix}-${i}`,
          name: `Produk ${i}`,
          category: 'Uji',
          basePrice: 1000 * i,
          sortOrder: 900_000 + (i % 3),
        },
      });
    }
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard++) {
      const page = await call('GET', '/products', {
        cookie: spv,
        query: { q: prefix, limit: '3', ...(cursor && { cursor }) },
      });
      sizes.push(page.body.items.length);
      seen.push(...page.body.items.map((p: { skuCode: string }) => p.skuCode));
      if (!page.body.nextCursor) break;
      cursor = page.body.nextCursor;
    }
    expect(sizes).toEqual([3, 3, 1]);
    expect(new Set(seen).size).toBe(7);
  });

  it('searches by SKU, name and barcode ignoring case, and treats % and _ literally', async () => {
    const prefix = `SRC${stamp()}`;
    const barcode = ean(3);
    await call('POST', '/products', {
      cookie: spv,
      body: {
        skuCode: `${prefix}-A`,
        name: 'Sabun Wajah Lembut',
        category: 'Uji',
        basePrice: 1000,
        barcode,
      },
    });
    const find = async (q: string) =>
      (await call('GET', '/products', { cookie: spv, query: { q } })).body.items.length;
    expect(await find(prefix.toLowerCase())).toBe(1);
    expect(await find('wajah lembut')).toBeGreaterThanOrEqual(1);
    expect(await find(barcode)).toBe(1);
    expect(await find('%')).toBe(0);
    expect(await find('_')).toBe(0);
  });
});

describe('importing products from CSV', () => {
  const HEADER = 'sku_code,name,category,variant_size,barcode,base_price,is_active,sort_order';
  const importCsv = (csv: string, dryRun: boolean) =>
    call('POST', '/products/import', { cookie: spv, body: { csv, dryRun } });
  const urCount = async () =>
    (await appSql`select count(*)::int as n from products where sku_code like 'UR-%'`)[0]
      ?.n as number;

  it('the sample file: a dry run changes nothing, the real run creates 31, a repeat changes nothing', async () => {
    const sample = readFileSync('data/products.sample.csv', 'utf8');
    expect(await urCount()).toBe(0);

    const dry = await importCsv(sample, true);
    expect(dry.status).toBe(200);
    expect(dry.body).toEqual({
      dryRun: true,
      ok: true,
      created: 31,
      updated: 0,
      unchanged: 0,
      issues: [],
    });
    expect(await urCount()).toBe(0); // nothing written

    const real = await importCsv(sample, false);
    expect(real.body).toEqual({
      dryRun: false,
      ok: true,
      created: 31,
      updated: 0,
      unchanged: 0,
      issues: [],
    });
    expect(await urCount()).toBe(31);

    const again = await importCsv(sample, false);
    expect(again.body).toMatchObject({ ok: true, created: 0, updated: 0, unchanged: 31 });

    const prices =
      await appSql`select min(base_price)::int as lo, max(base_price)::int as hi from products where sku_code like 'UR-%'`;
    expect([prices[0]?.lo, prices[0]?.hi]).toEqual([85000, 520000]);
  });

  it('updates changed rows and reports exactly that', async () => {
    const sample = readFileSync('data/products.sample.csv', 'utf8');
    const changed = sample.replace(
      'UR-01,Gel Pembersih Lembut,Pembersih,200 ml,8999990000010,145000',
      'UR-01,Gel Pembersih Lembut,Pembersih,200 ml,8999990000010,150000',
    );
    expect(changed).not.toBe(sample);
    const dry = await importCsv(changed, true);
    expect(dry.body).toMatchObject({ created: 0, updated: 1, unchanged: 30 });
    await importCsv(changed, false);
    const [row] = await db.select().from(products).where(eq(products.skuCode, 'UR-01'));
    expect(row?.basePrice).toBe(150000);
    await importCsv(sample, false); // put it back
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, 'product.imported'));
    expect(audit.length).toBeGreaterThanOrEqual(3);
  });

  it('is all or nothing: one bad row among good ones writes nothing', async () => {
    const tag = stamp();
    const csv = [
      HEADER,
      `AON-${tag}-1,Baik Satu,Uji,,,1000,,`,
      `AON-${tag}-2,Salah EAN,Uji,,4006381333932,1000,,`,
      `AON-${tag}-3,Baik Tiga,Uji,,,1000,,`,
    ].join('\n');
    const result = await importCsv(csv, false);
    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(false);
    expect(result.body.issues).toEqual([
      { line: 3, field: 'barcode', code: 'bad_ean13', value: '4006381333932' },
    ]);
    expect(result.body).toMatchObject({ created: 0, updated: 0 });
    const rows = await appSql`select 1 from products where sku_code like ${`AON-${tag}-%`}`;
    expect(rows).toHaveLength(0);
  });

  it('refuses a barcode that already belongs to another SKU', async () => {
    const tag = stamp();
    const barcode = ean(4);
    await importCsv([HEADER, `OWN-${tag},Pemilik,Uji,,${barcode},1000,,`].join('\n'), false);
    const clash = await importCsv(
      [HEADER, `NEW-${tag},Pendatang,Uji,,${barcode},1000,,`].join('\n'),
      true,
    );
    expect(clash.body.ok).toBe(false);
    expect(clash.body.issues).toEqual([
      { line: 2, field: 'barcode', code: 'barcode_taken', value: barcode },
    ]);
    // the owner keeps its own barcode when re-imported
    expect(
      (await importCsv([HEADER, `OWN-${tag},Pemilik,Uji,,${barcode},1000,,`].join('\n'), true)).body
        .ok,
    ).toBe(true);
  });

  it('reports a structural problem as an issue, not a crash', async () => {
    const result = await importCsv('sku_code,name\nA,B', true);
    expect(result.body.ok).toBe(false);
    expect(result.body.issues.map((i: { code: string }) => i.code)).toEqual([
      'missing_column',
      'missing_column',
    ]);
  });

  it('is not available to a BA', async () => {
    const ba = await signIn(await makeUser(db));
    expect(
      (await call('POST', '/products/import', { cookie: ba, body: { csv: HEADER, dryRun: true } }))
        .status,
    ).toBe(403);
  });
});

describe('users', () => {
  const create = (username: string, role: 'sales' | 'spv' = 'sales') =>
    call('POST', '/users', { cookie: spv, body: { username, fullName: 'Pengguna Baru', role } });

  it('creates an account with a temporary password that must be changed at first sign in', async () => {
    const username = `baru${stamp().toLowerCase()}`;
    const made = await create(username.toUpperCase());
    expect(made.status).toBe(201);
    expect(made.body.user).toMatchObject({
      username,
      role: 'sales',
      mustChangePassword: true,
      isActive: true,
    });
    expect(made.body.temporaryPassword).toHaveLength(12);

    const loggedIn = await call('POST', '/auth/login', {
      body: { username, password: made.body.temporaryPassword },
    });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body.mustChangePassword).toBe(true);

    expect((await create(username)).status).toBe(409);
    expect((await create('x')).status).toBe(400);
  });

  it('never writes a password or hash to the audit log', async () => {
    const username = `aud${stamp().toLowerCase()}`;
    const made = await create(username);
    await call('POST', '/users/{id}/reset-password', {
      cookie: spv,
      params: { id: made.body.user.id },
    });
    const rows = await db.select().from(auditLog).where(like(auditLog.action, 'user.%'));
    const text = JSON.stringify(rows);
    expect(text).not.toContain(made.body.temporaryPassword);
    expect(text).not.toMatch(/argon2|password_hash|passwordHash/);
  });

  it('deactivating signs the user out at once and blocks sign in; reactivating restores it', async () => {
    const target = await makeUser(db);
    const cookie = await signIn(target);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(200);

    const off = await call('PATCH', '/users/{id}', {
      cookie: spv,
      params: { id: target.id },
      body: { isActive: false },
    });
    expect(off.body.isActive).toBe(false);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
    expect(
      (
        await call('POST', '/auth/login', {
          body: { username: target.username, password: PASSWORD },
        })
      ).status,
    ).toBe(401);

    await call('PATCH', '/users/{id}', {
      cookie: spv,
      params: { id: target.id },
      body: { isActive: true },
    });
    expect(
      (
        await call('POST', '/auth/login', {
          body: { username: target.username, password: PASSWORD },
        })
      ).status,
    ).toBe(200);
  });

  it('changing a role signs the user out everywhere; editing a name does not', async () => {
    const target = await makeUser(db);
    const cookie = await signIn(target);
    await call('PATCH', '/users/{id}', {
      cookie: spv,
      params: { id: target.id },
      body: { fullName: 'Nama Baru', phone: '0812' },
    });
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(200);
    await call('PATCH', '/users/{id}', {
      cookie: spv,
      params: { id: target.id },
      body: { role: 'spv' },
    });
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
    const again = await call('POST', '/auth/login', {
      body: { username: target.username, password: PASSWORD },
    });
    expect(again.body.role).toBe('spv');
  });

  it('a supervisor cannot lock themselves out', async () => {
    const me = await makeUser(db, { role: 'spv' });
    const cookie = await signIn(me);
    for (const body of [{ isActive: false }, { role: 'sales' }]) {
      const r = await call('PATCH', '/users/{id}', { cookie, params: { id: me.id }, body });
      expect([r.status, r.body.code], JSON.stringify(body)).toEqual([403, 'FORBIDDEN']);
    }
    expect(
      (
        await call('PATCH', '/users/{id}', {
          cookie,
          params: { id: me.id },
          body: { fullName: 'Nama Saya' },
        })
      ).status,
    ).toBe(200);
  });

  it('resetting a password signs the user out, kills the old password and forces a change', async () => {
    const target = await makeUser(db);
    const cookie = await signIn(target);
    const reset = await call('POST', '/users/{id}/reset-password', {
      cookie: spv,
      params: { id: target.id },
    });
    expect(reset.status).toBe(200);
    expect(reset.body.temporaryPassword).toHaveLength(12);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
    expect(
      (
        await call('POST', '/auth/login', {
          body: { username: target.username, password: PASSWORD },
        })
      ).status,
    ).toBe(401);
    const fresh = await call('POST', '/auth/login', {
      body: { username: target.username, password: reset.body.temporaryPassword },
    });
    expect([fresh.status, fresh.body.mustChangePassword]).toEqual([200, true]);
    expect(
      (
        await call('POST', '/users/{id}/reset-password', {
          cookie: spv,
          params: { id: '0192a000-0000-7000-8000-0000000000bb' },
        })
      ).status,
    ).toBe(404);
  });

  it('lists and searches accounts', async () => {
    const tag = stamp().toLowerCase();
    await create(`cari${tag}a`);
    await create(`cari${tag}b`);
    const list = await call('GET', '/users', { cookie: spv, query: { q: `cari${tag}` } });
    expect(list.body.items.map((u: { username: string }) => u.username)).toEqual([
      `cari${tag}a`,
      `cari${tag}b`,
    ]);
    expect(JSON.stringify(list.body)).not.toMatch(/argon2|passwordHash/);
  });
});

describe('outlets', () => {
  it('creates, edits and deactivates; the code never changes; a BA never sees inactive ones', async () => {
    const code = `OUT${stamp()}`.slice(0, 12);
    const made = await call('POST', '/outlets', {
      cookie: spv,
      body: {
        code: code.toLowerCase(),
        name: `Outlet ${code}`,
        city: 'Bandung',
        address: 'Jl. Contoh 1',
      },
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      code,
      city: 'Bandung',
      isActive: true,
      stockInitialized: false,
    });

    expect(
      (await call('POST', '/outlets', { cookie: spv, body: { code, name: 'Lagi', city: 'x' } }))
        .body.details.field,
    ).toBe('code');
    expect(
      (
        await call('POST', '/outlets', {
          cookie: spv,
          body: { code: 'bad code', name: 'x', city: 'x' },
        })
      ).status,
    ).toBe(400);

    const edited = await call('PATCH', '/outlets/{id}', {
      cookie: spv,
      params: { id: made.body.id },
      body: { name: 'Nama Baru', code: 'HACK', isActive: false },
    });
    expect(edited.body).toMatchObject({ code, name: 'Nama Baru', isActive: false });

    const ba = await signIn(await makeUser(db));
    const visible = await call('GET', '/outlets', { cookie: ba, query: { q: code } });
    expect(visible.body.items).toEqual([]);
    const asSpv = await call('GET', '/outlets', {
      cookie: spv,
      query: { q: code, includeInactive: 'true' },
    });
    expect(asSpv.body.items).toHaveLength(1);
  });
});

describe('outlet prices', () => {
  const add = (
    outletId: string,
    productId: string,
    from: string,
    to: string | null,
    price = 99000,
  ) =>
    call('POST', '/outlet-prices', {
      cookie: spv,
      body: { outletId, productId, price, validFrom: from, validTo: to },
    });

  it('rejects overlapping ranges, allows adjacent ones, and lets a range be ended', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db);
    const first = await add(outlet.id, product, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z');
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ price: 99000, validTo: '2026-11-10T00:00:00.000Z' });

    for (const [from, to] of [
      ['2026-11-05T00:00:00Z', '2026-11-20T00:00:00Z'],
      ['2026-10-25T00:00:00Z', '2026-11-02T00:00:00Z'],
      ['2026-11-09T00:00:00Z', null],
    ] as const) {
      const clash = await add(outlet.id, product, from, to);
      expect([clash.status, clash.body.code, clash.body.details.reason], from).toEqual([
        409,
        'CONFLICT',
        'overlap',
      ]);
    }
    const adjacent = await add(outlet.id, product, '2026-11-10T00:00:00Z', null, 88000);
    expect(adjacent.status).toBe(201);

    const ended = await call('PATCH', '/outlet-prices/{id}', {
      cookie: spv,
      params: { id: adjacent.body.id },
      body: { validTo: '2026-12-01T00:00:00Z' },
    });
    expect(ended.body.validTo).toBe('2026-12-01T00:00:00.000Z');
    expect((await add(outlet.id, product, '2026-12-01T00:00:00Z', null, 77000)).status).toBe(201);

    const reopen = await call('PATCH', '/outlet-prices/{id}', {
      cookie: spv,
      params: { id: adjacent.body.id },
      body: { validTo: null },
    });
    expect(reopen.status).toBe(409); // would now overlap the range that follows

    const list = await call('GET', '/outlet-prices', {
      cookie: spv,
      query: { outletId: outlet.id, productId: product },
    });
    expect(list.body.items.map((p: { price: number }) => p.price)).toEqual([99000, 88000, 77000]);
  });

  it('validates the range and the references', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db);
    const reversed = await add(outlet.id, product, '2026-11-10T00:00:00Z', '2026-11-01T00:00:00Z');
    expect([reversed.status, reversed.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(
      (await add(outlet.id, '0192a000-0000-7000-8000-0000000000cc', '2026-11-01T00:00:00Z', null))
        .status,
    ).toBe(404);
    expect(
      (await add('0192a000-0000-7000-8000-0000000000dd', product, '2026-11-01T00:00:00Z', null))
        .status,
    ).toBe(404);
    expect(
      (
        await call('POST', '/outlet-prices', {
          cookie: spv,
          body: {
            outletId: outlet.id,
            productId: product,
            price: -5,
            validFrom: '2026-11-01T00:00:00Z',
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('POST', '/outlet-prices', {
          cookie: spv,
          body: { outletId: outlet.id, productId: product, price: 1000, validFrom: 'besok' },
        })
      ).status,
    ).toBe(400);
  });
});
