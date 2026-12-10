import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog, baOutlets, baRegions } from '../../src/server/db/schema';
import { getToday } from '../../src/server/services/shifts';
import { planWorkplaces, setWorkplaces, workplacesOf } from '../../src/server/services/workplaces';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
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

/**
 * Revision 9 (D167): a DA works at stores assigned one by one, in any regions, instead of every store
 * of one region. Without an assignment the DA keeps the stores of the main region.
 */
const { appDb: db } = openConnections();
let restoreCatalog = async () => {};
afterAll(() => restoreCatalog());
beforeAll(async () => {
  await configureApi();
  restoreCatalog = await parkCatalog(db);
  // a few products once for the whole file: the catalog is shared by every test file, and a count list
  // has at most 500 lines, so products are not added per test
  await createProducts(db, 2);
});

/**
 * Opens a day through the API with every active product counted. Other test files add products while
 * this one runs (one shared database), so a count list read a moment ago can miss one; the request is
 * then sent again with a fresh list. Any other answer is returned as it is.
 */
async function tryOpen(cookie: string, outletId: string) {
  for (let attempt = 0; ; attempt++) {
    const res = await call('POST', '/shifts/open', {
      cookie,
      body: { clientUuid: crypto.randomUUID(), outletId, counts: await allCounts(db, 2) },
    });
    if (res.body?.code !== 'VALIDATION_FAILED' || attempt >= 4) return res;
  }
}

async function world() {
  const south = await createRegion(db);
  const west = await createRegion(db);
  const pim = await createOutlet(db, south.id, { name: `PIM ${crypto.randomUUID().slice(0, 6)}` });
  const kokas = await createOutlet(db, south.id);
  const puri = await createOutlet(db, west.id, { name: `Puri ${crypto.randomUUID().slice(0, 6)}` });
  const ba = await createBa(db, south.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  return { south, west, pim, kokas, puri, ba, manager, spv };
}

describe('the stores a DA may work at', () => {
  it('falls back to the main region while nothing is assigned', async () => {
    const w = await world();
    const before = await workplacesOf(db, w.ba.id);
    expect(before.source).toBe('REGION');
    expect(before.outlets.map((o) => o.id).sort()).toEqual([w.pim.id, w.kokas.id].sort());
  });

  it('lists exactly the assigned stores, across regions, on the DA start screen', async () => {
    const w = await world();
    await setWorkplaces(db, context(w.manager.id), actorOf(w.manager), w.ba.id, [
      w.pim.id,
      w.puri.id,
    ]);
    const today = await getToday(db, actorOf(w.ba), new Date());
    expect(today.outlets.map((o) => o.id).sort()).toEqual([w.pim.id, w.puri.id].sort());
    expect(today.outlets.find((o) => o.id === w.puri.id)?.regionName).toBe(w.west.name);
    // the store of the main region that was not chosen is not offered any more
    expect(today.outlets.some((o) => o.id === w.kokas.id)).toBe(false);
  });

  it('opens a day at an assigned store in another region, and refuses a store that is not assigned', async () => {
    const w = await world();
    await setWorkplaces(db, context(w.manager.id), actorOf(w.manager), w.ba.id, [w.puri.id]);
    const cookie = await sessionCookie(db, w.ba);
    const refused = await tryOpen(cookie, w.kokas.id);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('OUTLET_NOT_ALLOWED');
    const opened = await tryOpen(cookie, w.puri.id);
    expect(opened.status).toBe(201);
    expect(opened.body.outletId).toBe(w.puri.id);
  });

  it('says there is nowhere to work when there is no store and no main region', async () => {
    const w = await world();
    const loose = await makeUser(db, { role: 'BA' });
    expect((await workplacesOf(db, loose.id)).source).toBe('NONE');
    const today = await getToday(db, actorOf(loose), new Date());
    expect(today.region).toBeNull();
    expect(today.outlets).toEqual([]);
    const res = await tryOpen(await sessionCookie(db, loose), w.pim.id);
    expect(res.body.code).toBe('NO_REGION');
  });

  it('sets the main region from the stores when the DA has none, and audits the change', async () => {
    const w = await world();
    const loose = await makeUser(db, { role: 'BA' });
    await setWorkplaces(db, context(w.manager.id), actorOf(w.manager), loose.id, [
      w.puri.id,
      w.pim.id,
      w.kokas.id,
    ]);
    const [home] = await db.select().from(baRegions).where(eq(baRegions.baId, loose.id));
    // two of the three stores are in the south region
    expect(home?.regionId).toBe(w.south.id);
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, loose.id), eq(auditLog.action, 'user.workplaces_set')));
    expect(entry?.after).toMatchObject({ added: 3, removed: 0, regionSet: w.south.id });
  });

  it('replaces the list, keeps the work days, and can remove every store', async () => {
    const w = await world();
    const ctx = context(w.manager.id);
    await setWorkplaces(db, ctx, actorOf(w.manager), w.ba.id, [w.pim.id, w.puri.id]);
    const shift = await open(db, w.ba, w.pim.id);
    await setWorkplaces(db, ctx, actorOf(w.manager), w.ba.id, [w.puri.id]);
    const rows = await db.select().from(baOutlets).where(eq(baOutlets.baId, w.ba.id));
    expect(rows.map((r) => r.outletId)).toEqual([w.puri.id]);
    // the day opened at the store that was removed stays where it was
    expect(shift.outletId).toBe(w.pim.id);
    await setWorkplaces(db, ctx, actorOf(w.manager), w.ba.id, []);
    expect((await workplacesOf(db, w.ba.id)).source).toBe('REGION');
  });
});

describe('who may assign stores', () => {
  it('Manager, Superadmin and SPV may; a DA may not; nobody may assign stores to a non DA', async () => {
    const w = await world();
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const put = async (user: Parameters<typeof sessionCookie>[1], target = w.ba.id) =>
      call('PUT', '/users/{id}/workplaces', {
        cookie: await sessionCookie(db, user),
        params: { id: target },
        body: { outletIds: [w.pim.id] },
      });
    expect((await put(w.manager)).status).toBe(200);
    expect((await put(superadmin)).status).toBe(200);
    expect((await put(w.spv)).status).toBe(200);
    expect((await put(w.ba)).status).toBe(403);
    // an SPV may not touch a Manager; a store list for a Manager makes no sense
    expect((await put(w.spv, w.manager.id)).status).toBe(403);
    expect((await put(superadmin, w.manager.id)).status).toBe(400);
    const read = await call('GET', '/users/{id}/workplaces', {
      cookie: await sessionCookie(db, w.spv),
      params: { id: w.ba.id },
    });
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ source: 'ASSIGNED' });
    expect(read.body.outlets.map((o: { outletId: string }) => o.outletId)).toEqual([w.pim.id]);
  });

  it('refuses a store that does not exist, and shows the count in the list of accounts', async () => {
    const w = await world();
    await expect(
      setWorkplaces(db, context(w.manager.id), actorOf(w.manager), w.ba.id, [crypto.randomUUID()]),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await setWorkplaces(db, context(w.manager.id), actorOf(w.manager), w.ba.id, [
      w.pim.id,
      w.puri.id,
    ]);
    const list = await call('GET', '/users', {
      cookie: await sessionCookie(db, w.manager),
      query: { role: 'BA', q: w.ba.username },
    });
    expect(list.body.items[0]).toMatchObject({ workplaceCount: 2 });
  });
});

describe('loading the assignments from the coverage sheet', () => {
  it('matches DA by username and stores by Guardian or our name, and reports what it cannot find', async () => {
    const w = await world();
    const rows = [
      { store: w.pim.name, area: 'X', ba: 'SHEET DA' },
      { store: w.puri.name, area: 'Y', ba: 'SHEET DA' },
      { store: 'GUARD TOKO YANG TIDAK ADA', area: 'Y', ba: 'SHEET DA' },
      { store: w.kokas.name, area: 'X', ba: '' },
      { store: w.kokas.name, area: 'X', ba: 'ORANG ASING' },
    ];
    const plan = await planWorkplaces(db, rows, (name) =>
      name === 'SHEET DA' ? w.ba.username : 'orang.asing',
    );
    const mine = plan.das.find((d) => d.sheetName === 'SHEET DA');
    expect(mine).toMatchObject({ baId: w.ba.id, unknownStores: ['GUARD TOKO YANG TIDAK ADA'] });
    expect(mine?.outletIds.sort()).toEqual([w.pim.id, w.puri.id].sort());
    expect(plan.das.find((d) => d.sheetName === 'ORANG ASING')?.baId).toBeNull();
  });
});
