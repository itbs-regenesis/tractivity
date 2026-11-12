import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, businessDateOf } from '../../src/domain/dates';
import { AppError } from '../../src/domain/errors';
import { auditLog, shifts, trafficReports, users } from '../../src/server/db/schema';
import { purgeDummy } from '../../src/server/seed/purge';
import { listActivity } from '../../src/server/services/activity';
import {
  classifyStores,
  ensureClassificationDefaults,
  explainStore,
  saveClassRule,
  saveStoreClass,
  saveStoreVariable,
  setStoreVariableValue,
} from '../../src/server/services/classification';
import { createStockVisit, saveTraffic, trafficRevisions } from '../../src/server/services/field';
import { createScorecard, listScorecards } from '../../src/server/services/scorecards';
import {
  getProductStock,
  getStoreStockDetail,
  getStoreStockList,
} from '../../src/server/services/store-stock';
import {
  APP_URL,
  call,
  configureApi,
  findRoute,
  freshIp,
  makeUser,
  sessionCookie,
} from './api-helpers';
import {
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
  rawSale,
  rawShift,
} from './fixtures';
import { expectDbError, openConnections } from './helpers';

const { appDb: db, appSql, migratorSql } = openConnections();
beforeAll(configureApi);

// A 1x1 PNG: the smallest real picture.
const PNG = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

const YES_NO_KEYS = [
  'planogram_sesuai',
  'header_logo',
  'hero_eye_level',
  'price_tag',
  'tester_tersedia',
  'stok_lengkap',
  'ada_promosi',
];
const fullAnswers = (yes = 7): Record<string, string | number | Record<string, string>> => ({
  ...Object.fromEntries(YES_NO_KEYS.map((key, i) => [key, i < yes ? 'YA' : 'TIDAK'])),
  sales_kompetitor: {
    LRP: '15-25 jt',
    BIODERMA: '25-40 jt',
    CETAPHIL: '10-15 jt',
    LABORE: '<10 jt',
    ERHA: '>40 jt',
  },
});
const photo = (fieldKey = 'foto_planogram') => ({ fieldKey, fileName: 'rak.png', bytes: PNG });

const codeOf = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return 'OK';
};

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
  const productIds = await createProducts(db, 3);
  return { region, outlet, ba, manager, spv, superadmin, productIds };
}

describe('the Superadmin', () => {
  it('sets any password, forces a change, ends the sessions and never writes the password down', async () => {
    const w = await world();
    const victim = await makeUser(db, { role: 'BA' });
    const oldCookie = await sessionCookie(db, victim);
    const cookie = await sessionCookie(db, w.superadmin);

    const weak = await call('POST', '/users/{id}/set-password', {
      cookie,
      params: { id: victim.id },
      body: { password: 'short' },
    });
    expect(weak.status).toBe(400);

    const done = await call('POST', '/users/{id}/set-password', {
      cookie,
      params: { id: victim.id },
      body: { password: 'Hijau-Daun-Segar-91' },
    });
    expect(done.status).toBe(200);
    const [row] = await db.select().from(users).where(eq(users.id, victim.id));
    expect(row?.mustChangePassword).toBe(true);
    // the old session is gone
    const stale = await call('GET', '/today', { cookie: oldCookie });
    expect(stale.status).toBe(401);
    // the audit entry names the action and never carries the password
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'user.password_set'), eq(auditLog.entityId, victim.id)));
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry)).not.toContain('Hijau-Daun');

    // a Manager, an SPV and a BA may not
    for (const other of [w.manager, w.spv, w.ba]) {
      const denied = await call('POST', '/users/{id}/set-password', {
        cookie: await sessionCookie(db, other),
        params: { id: victim.id },
        body: { password: 'Hijau-Daun-Segar-92' },
      });
      expect(denied.status).toBe(403);
    }
  });

  it('is invisible to a Manager and cannot be changed by one', async () => {
    const w = await world();
    const managerCookie = await sessionCookie(db, w.manager);
    const list = await call('GET', '/users', { cookie: managerCookie, query: { limit: '100' } });
    expect(list.status).toBe(200);
    expect(list.body.items.some((u: { id: string }) => u.id === w.superadmin.id)).toBe(false);
    const reset = await call('POST', '/users/{id}/reset-password', {
      cookie: managerCookie,
      params: { id: w.superadmin.id },
    });
    expect([403, 404]).toContain(reset.status);
    const demote = await call('PATCH', '/users/{id}', {
      cookie: managerCookie,
      params: { id: w.superadmin.id },
      body: { role: 'BA' },
    });
    expect([403, 404]).toContain(demote.status);
  });

  it('cannot switch itself off or demote itself', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.superadmin);
    const off = await call('PATCH', '/users/{id}', {
      cookie,
      params: { id: w.superadmin.id },
      body: { isActive: false },
    });
    expect(off.status).toBe(403);
    const demote = await call('PATCH', '/users/{id}', {
      cookie,
      params: { id: w.superadmin.id },
      body: { role: 'MANAGER' },
    });
    expect(demote.status).toBe(403);
  });

  it('opens the system pages only to the Superadmin', async () => {
    const w = await world();
    for (const path of [
      '/system/info',
      '/system/sessions',
      '/system/lockouts',
      '/system/login-activity',
    ]) {
      const denied = await call('GET', path, { cookie: await sessionCookie(db, w.manager) });
      expect(denied.status, path).toBe(403);
      const ok = await call('GET', path, { cookie: await sessionCookie(db, w.superadmin) });
      expect(ok.status, path).toBe(200);
    }
    const info = await call('GET', '/system/info', {
      cookie: await sessionCookie(db, w.superadmin),
    });
    expect(info.body.database.version).toMatch(/^\d+/);
    expect(info.body.tables.length).toBeGreaterThan(5);
    expect(JSON.stringify(info.body)).not.toMatch(/password|secret|postgres:\/\//i);
  });

  it('lists sessions, refuses to end its own, ends another, and lifts a lock', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.superadmin);
    const victim = await makeUser(db, { role: 'BA' });
    const victimCookie = await sessionCookie(db, victim);
    const list = await call('GET', '/system/sessions', { cookie });
    const mine = list.body.items.find((s: { isCurrent: boolean }) => s.isCurrent);
    const theirs = list.body.items.find((s: { userId: string }) => s.userId === victim.id);
    expect(mine).toBeDefined();
    expect(theirs).toBeDefined();
    const own = await call('DELETE', '/system/sessions/{id}', { cookie, params: { id: mine.id } });
    expect(own.status).toBe(409);
    const ended = await call('DELETE', '/system/sessions/{id}', {
      cookie,
      params: { id: theirs.id },
    });
    expect(ended.status).toBe(200);
    expect((await call('GET', '/today', { cookie: victimCookie })).status).toBe(401);

    // five wrong passwords lock the account; the Superadmin lifts the lock
    const locked = await makeUser(db, { role: 'BA' });
    for (let i = 0; i < 5; i++) {
      await call('POST', '/auth/login', {
        body: { username: locked.username, password: 'Salah-Salah-123' },
      });
    }
    const blocked = await call('POST', '/auth/login', {
      body: { username: locked.username, password: locked.password },
    });
    expect(blocked.status).toBe(429);
    const lockouts = await call('GET', '/system/lockouts', { cookie });
    expect(
      lockouts.body.items.some((l: { username: string }) => l.username === locked.username),
    ).toBe(true);
    const lifted = await call('DELETE', '/system/lockouts/{username}', {
      cookie,
      params: { username: locked.username },
    });
    expect(lifted.status).toBe(200);
    const again = await call('POST', '/auth/login', {
      body: { username: locked.username, password: locked.password },
    });
    expect(again.status).toBe(200);
  });
});

describe('the work shift and the two Data Traffic notes', () => {
  it('stores the shift the BA chose, and nothing when none was sent', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.ba);
    const today = await call('GET', '/today', { cookie });
    const bad = await call('POST', '/shifts/open', {
      cookie,
      body: {
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        workShift: 'MALAM',
        counts: today.body.catalogue.map((p: { id: string }) => ({ productId: p.id, qty: 1 })),
      },
    });
    expect(bad.status).toBe(400);
    const good = await call('POST', '/shifts/open', {
      cookie,
      body: {
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        workShift: 'MIDDLE',
        counts: today.body.catalogue.map((p: { id: string }) => ({ productId: p.id, qty: 2 })),
      },
    });
    expect(good.status).toBe(201);
    expect(good.body.workShift).toBe('MIDDLE');
    const again = await call('GET', '/today', { cookie });
    expect(again.body.shift.workShift).toBe('MIDDLE');
    const [row] = await db.select().from(shifts).where(eq(shifts.baId, w.ba.id));
    expect(row?.workShift).toBe('MIDDLE');

    // the database refuses a value outside the three shifts
    await expectDbError(
      () => appSql`update shifts set work_shift = 'MALAM' where id = ${row?.id as string}`,
    );

    const other = await createBa(db, w.region.id);
    const outlet2 = await createOutlet(db, w.region.id);
    const noShift = await open(db, other, outlet2.id);
    expect(noShift.workShift).toBeNull();
  });

  it('keeps the stock-out and competitor notes in every version of the day', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const now = new Date();
    await saveTraffic(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      {
        clientUuid: crypto.randomUUID(),
        visitors: 30,
        approached: 10,
        browsing: 5,
        stockOutNote: 'Cica Daily kosong 3 hari',
        competitorActivity: 'Bioderma promo beli 2 gratis 1',
      },
      now,
    );
    await saveTraffic(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { clientUuid: crypto.randomUUID(), visitors: 35, approached: 12, browsing: 6 },
      new Date(now.getTime() + 60_000),
    );
    const [first] = await db.select().from(trafficReports).where(eq(trafficReports.baId, w.ba.id));
    const revisions = await trafficRevisions(db, first?.shiftId as string);
    expect(revisions.items).toHaveLength(2);
    const oldest = revisions.items.at(-1);
    expect(oldest?.stockOutNote).toBe('Cica Daily kosong 3 hari');
    expect(oldest?.competitorActivity).toBe('Bioderma promo beli 2 gratis 1');
    expect(revisions.items[0]?.stockOutNote).toBeNull();

    // too long a note is refused at the door
    const cookie = await sessionCookie(db, w.ba);
    const long = await call('POST', '/traffic', {
      cookie,
      body: {
        clientUuid: crypto.randomUUID(),
        visitors: 1,
        approached: 0,
        browsing: 0,
        stockOutNote: 'x'.repeat(501),
      },
    });
    expect(long.status).toBe(400);
  });
});

describe('the scorecard', () => {
  it('records the answers with a picture, scores them, is idempotent and never changes', async () => {
    const w = await world();
    const input = {
      clientUuid: crypto.randomUUID(),
      outletId: w.outlet.id,
      answers: fullAnswers(5),
    };
    const card = await createScorecard(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      input,
      [photo()],
      new Date(),
    );
    expect(card.yesCount).toBe(5);
    expect(card.yesTotal).toBe(7);
    expect(card.photoCount).toBe(1);
    expect(card.photos[0]?.fieldKey).toBe('foto_planogram');
    expect(card.fields.length).toBeGreaterThan(10);

    const repeat = await createScorecard(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      input,
      [photo()],
      new Date(),
    );
    expect(repeat.id).toBe(card.id);

    // append only: not even a typo can be corrected in place
    await expectDbError(() => appSql`update scorecards set yes_count = 0 where id = ${card.id}`);
    await expectDbError(() => appSql`delete from scorecards where id = ${card.id}`);
    await expectDbError(() => appSql`delete from scorecard_photos`);
    const page = await listScorecards(db, { outletId: w.outlet.id, limit: 10 });
    expect(page.items.map((i) => i.id)).toContain(card.id);
  });

  it('refuses missing answers, unknown questions and anything that is not a picture', async () => {
    const w = await world();
    const run = (answers: Record<string, unknown>, photos = [photo()]) =>
      codeOf(() =>
        createScorecard(
          db,
          context(w.spv.id),
          actorOf(w.spv),
          { clientUuid: crypto.randomUUID(), outletId: w.outlet.id, answers: answers as never },
          photos,
          new Date(),
        ),
      );
    expect(await run({})).toBe('VALIDATION_FAILED');
    expect(await run({ ...fullAnswers(), hantu: 'ya' })).toBe('VALIDATION_FAILED');
    expect(await run({ ...fullAnswers(), planogram_sesuai: 'MUNGKIN' })).toBe('VALIDATION_FAILED');
    expect(await run(fullAnswers(), [])).toBe('VALIDATION_FAILED');
    // a web page renamed to .png is not a picture
    const fake = {
      fieldKey: 'foto_planogram',
      fileName: 'rak.png',
      bytes: new TextEncoder().encode('<html><script>alert(1)</script></html>'),
    };
    expect(await run(fullAnswers(), [fake])).toBe('FILE_TYPE_UNSUPPORTED');
    // two pictures for a one picture question
    expect(await run(fullAnswers(), [photo(), photo()])).toBe('VALIDATION_FAILED');
    // an unknown store
    expect(
      await codeOf(() =>
        createScorecard(
          db,
          context(w.spv.id),
          actorOf(w.spv),
          {
            clientUuid: crypto.randomUUID(),
            outletId: crypto.randomUUID(),
            answers: fullAnswers(),
          },
          [photo()],
          new Date(),
        ),
      ),
    ).toBe('NOT_FOUND');
  });

  it('arrives as a multipart form through the route; a BA and a plain body are refused', async () => {
    const w = await world();
    const build = (cookie: string, form: FormData | null) => {
      const { handler } = findRoute('POST', '/scorecards');
      const headers = new Headers({
        origin: APP_URL,
        host: 'app.test',
        'x-requested-with': 'tractivity',
        'x-forwarded-for': freshIp(),
        cookie,
      });
      if (!form) headers.set('content-type', 'application/json');
      return handler(
        new Request(`${APP_URL}/api/v1/scorecards`, {
          method: 'POST',
          headers,
          body: form ?? '{}',
        }),
        { params: Promise.resolve({}) },
      );
    };
    const form = new FormData();
    form.set(
      'data',
      JSON.stringify({
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        answers: fullAnswers(),
      }),
    );
    form.append('photo:foto_planogram', new File([PNG], 'rak.png', { type: 'image/png' }));
    const created = await build(await sessionCookie(db, w.spv), form);
    expect(created.status).toBe(201);
    const body = (await created.json()) as { id: string; photos: Array<{ id: string }> };

    const denied = await build(await sessionCookie(db, w.ba), form);
    expect(denied.status).toBe(403);
    const plain = await build(await sessionCookie(db, w.spv), null);
    expect(plain.status).toBe(415);

    // the picture is served to staff only, with nosniff, never cached
    const served = await call('GET', '/scorecards/photos/{id}', {
      cookie: await sessionCookie(db, w.manager),
      params: { id: body.photos[0]?.id as string },
    });
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    const noAccess = await call('GET', '/scorecards/photos/{id}', {
      cookie: await sessionCookie(db, w.ba),
      params: { id: body.photos[0]?.id as string },
    });
    expect(noAccess.status).toBe(403);
  });

  it('the Manager changes the questions; an old record keeps the questions it was filled with', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const before = await createScorecard(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      { clientUuid: crypto.randomUUID(), outletId: w.outlet.id, answers: fullAnswers() },
      [photo()],
      new Date(),
    );
    const added = await call('POST', '/scorecard-fields', {
      cookie,
      body: {
        label: 'Apakah ada standee di pintu masuk? (uji integrasi)',
        section: 'Promosi',
        kind: 'YESNO',
        required: false,
        options: {},
        sortOrder: 999,
        isActive: true,
      },
    });
    expect(added.status).toBe(200);
    const list = await call('GET', '/scorecard-fields', { cookie: await sessionCookie(db, w.spv) });
    expect(list.body.items.some((f: { key: string }) => f.key === added.body.key)).toBe(true);
    const spvWrite = await call('POST', '/scorecard-fields', {
      cookie: await sessionCookie(db, w.spv),
      body: {
        label: 'Tidak boleh',
        section: 'Promosi',
        kind: 'TEXT',
        required: false,
        options: {},
        sortOrder: 1,
        isActive: true,
      },
    });
    expect(spvWrite.status).toBe(403);

    const detail = await call('GET', '/scorecards/{id}', {
      cookie,
      params: { id: before.id },
    });
    expect(detail.body.fields.some((f: { key: string }) => f.key === added.body.key)).toBe(false);
  });
});

describe('the live stock of a store', () => {
  it('is the last count minus the units sold since, by status; an SPV count newer than the BA wins', async () => {
    const w = await world();
    const [p1, p2, p3] = w.productIds as [string, string, string];
    const day = addDays(businessDateOf(new Date()), -1);
    const shift = await rawShift(db, {
      baId: w.ba.id,
      outletId: w.outlet.id,
      date: day,
      opening: [
        [p1, 10],
        [p2, 2],
        [p3, 0],
      ],
      closing: [
        [p1, 8],
        [p2, 2],
        [p3, 0],
      ],
    });
    const hourAgo = new Date(Date.now() - 3_600_000);
    await rawSale(db, {
      shiftId: shift,
      baId: w.ba.id,
      outletId: w.outlet.id,
      date: day,
      at: hourAgo,
      items: [[p1, 3]],
    });
    // a voided sale counts for nothing
    await rawSale(db, {
      shiftId: shift,
      baId: w.ba.id,
      outletId: w.outlet.id,
      date: day,
      at: hourAgo,
      items: [[p2, 2]],
      voided: true,
    });

    const detail = await getStoreStockDetail(db, new Date(), w.outlet.id);
    const line = (id: string) => detail.lines.find((l) => l.productId === id);
    expect(line(p1)).toMatchObject({
      qty: 5,
      countedQty: 8,
      soldSince: 3,
      status: 'OK',
      source: 'BA_CLOSE',
    });
    expect(line(p2)).toMatchObject({ qty: 2, status: 'LOW' });
    expect(line(p3)).toMatchObject({ qty: 0, status: 'OUT' });
    expect(detail.lines[0]?.qty).toBe(0); // lowest first

    const list = await getStoreStockList(db, new Date(), {});
    const store = list.stores.find((s) => s.outletId === w.outlet.id);
    expect(store?.outCount).toBe(1);
    expect(store?.lowCount).toBe(1);

    const product = await getProductStock(db, new Date(), p1);
    const row = product.stores.find((s) => s.outletId === w.outlet.id);
    expect(row).toMatchObject({ qty: 5, productSold14Days: 3 });
    expect(product.lowLevel).toBeGreaterThanOrEqual(0);

    // the SPV counts the shelf afterwards: that count is the newest and wins
    await createStockVisit(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      {
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        restockAdvised: false,
        items: [{ productId: p1, qty: 1 }],
      },
      new Date(),
    );
    const after = await getStoreStockDetail(db, new Date(), w.outlet.id);
    expect(after.lines.find((l) => l.productId === p1)).toMatchObject({
      qty: 1,
      source: 'SPV',
      status: 'LOW',
    });
  });

  it('is open to staff and closed to a BA', async () => {
    const w = await world();
    for (const [user, status] of [
      [w.spv, 200],
      [w.manager, 200],
      [w.superadmin, 200],
      [w.ba, 403],
    ] as const) {
      const response = await call('GET', '/store-stock', { cookie: await sessionCookie(db, user) });
      expect(response.status).toBe(status);
    }
  });
});

describe('the store classification builder', () => {
  it('puts a store in the best class whose rule matches, never on a guess, and explains why', async () => {
    const w = await world();
    const actor = actorOf(w.manager);
    const ctx = context(w.manager.id);
    const now = new Date();
    const variable = await saveStoreVariable(
      db,
      ctx,
      {
        label: `Penjualan per hari (uji ${crypto.randomUUID().slice(0, 6)})`,
        kind: 'NUMBER',
        unit: 'juta',
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: true,
      },
      now,
    );
    const key = variable.key;
    expect(key).toMatch(/^penjualan_per_hari_uji/);
    await saveStoreClass(
      db,
      ctx,
      { code: 'UJ', label: 'Kelas uji', rank: 777, isDefault: false, isActive: true },
      now,
    );
    const withRule = await saveClassRule(
      db,
      ctx,
      'UJ',
      null,
      {
        name: 'Penjualan 100 juta',
        match: 'ALL',
        conditions: [{ variable: key, op: 'gte', value: 100 }],
        isActive: true,
      },
      now,
    );
    expect(withRule.rules).toHaveLength(1);

    // no value yet: the store is not guessed into the class
    const unknown = await classifyStores(db, now);
    expect(unknown.stores.find((s) => s.outletId === w.outlet.id)?.classCode).not.toBe('UJ');

    await setStoreVariableValue(db, ctx, actor, w.outlet.id, key, 150, now);
    const known = await classifyStores(db, now);
    expect(known.stores.find((s) => s.outletId === w.outlet.id)?.classCode).toBe('UJ');

    const why = await explainStore(db, now, w.outlet.id);
    expect(why.classCode).toBe('UJ');
    const group = why.trace.find((t) => t.classCode === 'UJ');
    expect(group?.rules[0]?.matched).toBe(true);
    expect(group?.rules[0]?.conditions[0]).toMatchObject({
      actual: 150,
      expected: 100,
      result: true,
    });

    // a new value is a new row: the old one stays as history
    await setStoreVariableValue(db, ctx, actor, w.outlet.id, key, 40, now);
    const lower = await classifyStores(db, new Date(now.getTime() + 1000));
    expect(lower.stores.find((s) => s.outletId === w.outlet.id)?.classCode).not.toBe('UJ');
  });

  it('refuses a rule on a variable that does not exist, and a wrong kind of value', async () => {
    const w = await world();
    const ctx = context(w.manager.id);
    const now = new Date();
    await ensureClassificationDefaults(db);
    const variable = await saveStoreVariable(
      db,
      ctx,
      {
        label: `Angka uji ${crypto.randomUUID().slice(0, 6)}`,
        kind: 'NUMBER',
        unit: null,
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: true,
      },
      now,
    );
    expect(
      await codeOf(() =>
        saveClassRule(
          db,
          ctx,
          'C',
          null,
          {
            name: 'Rusak',
            match: 'ALL',
            conditions: [{ variable: 'tidak_ada', op: 'gte', value: 1 }],
            isActive: true,
          },
          now,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await codeOf(() =>
        setStoreVariableValue(
          db,
          ctx,
          actorOf(w.manager),
          w.outlet.id,
          variable.key,
          'banyak',
          now,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
  });

  it('is the Manager builder only; staff read the results', async () => {
    const w = await world();
    const config = (user: Parameters<typeof sessionCookie>[1]) =>
      sessionCookie(db, user).then((cookie) => call('GET', '/classification/config', { cookie }));
    expect((await config(w.manager)).status).toBe(200);
    expect((await config(w.superadmin)).status).toBe(200);
    expect((await config(w.spv)).status).toBe(403);
    expect((await config(w.ba)).status).toBe(403);
    const results = await call('GET', '/classification', {
      cookie: await sessionCookie(db, w.spv),
    });
    expect(results.status).toBe(200);
    const write = await call('POST', '/classification/classes', {
      cookie: await sessionCookie(db, w.spv),
      body: { code: 'ZZ', label: 'x', rank: 1, isDefault: false, isActive: true },
    });
    expect(write.status).toBe(403);
  });
});

describe('the activity feed', () => {
  it('lists what BAs and supervisors recorded, newest first, and filters by kind', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const now = new Date();
    const feed = await listActivity(db, new Date(now.getTime() + 1000), { limit: 50 });
    expect(feed.items.length).toBeGreaterThan(0);
    const times = feed.items.map((i) => i.at);
    expect([...times].sort().reverse()).toEqual(times);
    const onlyOpened = await listActivity(db, now, { limit: 50, kind: 'SHIFT_OPENED' });
    expect(onlyOpened.items.every((i) => i.kind === 'SHIFT_OPENED')).toBe(true);
    const api = await call('GET', '/activity', {
      cookie: await sessionCookie(db, w.spv),
      query: { kind: 'SCORECARD' },
    });
    expect(api.status).toBe(200);
    expect((await call('GET', '/activity', { cookie: await sessionCookie(db, w.ba) })).status).toBe(
      403,
    );
  });
});

describe('hostile text', () => {
  const PAYLOADS = [
    "'; DROP TABLE users; --",
    "' OR '1'='1",
    '" OR ""="',
    "%' OR 1=1 --",
    "\\'; select pg_sleep(5); --",
    "1; update users set role = 'SUPERADMIN'",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a template injection payload, on purpose
    '${7*7}{{7*7}}',
    '<script>alert(1)</script>',
    '%_%_%',
    'ａｄｍｉｎ',
  ];

  it('is only ever text: search boxes, filters and saved fields give no error, no leak, no damage', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.superadmin);
    const usersBefore = (await migratorSql`select count(*)::int as n from users`)[0]?.n;
    const supers = (
      await migratorSql`select count(*)::int as n from users where role = 'SUPERADMIN'`
    )[0]?.n;

    for (const payload of PAYLOADS) {
      for (const [path, query] of [
        ['/users', { q: payload }],
        ['/store-stock', { q: payload }],
        ['/audit', { action: payload }],
        ['/audit', { entityType: payload }],
        ['/outlets', { q: payload }],
        ['/products', { q: payload }],
        ['/system/login-activity', { failedOnly: payload }],
      ] as const) {
        const response = await call('GET', path, { cookie, query: { ...query } });
        expect(response.status, `${path} ${payload}`).toBeLessThan(500);
      }
      // saved text comes back exactly as typed
      const saved = await call('POST', '/scorecard-fields', {
        cookie,
        body: {
          label: `Pertanyaan ${payload}`.slice(0, 300),
          section: 'Uji',
          kind: 'TEXT',
          required: false,
          options: {},
          sortOrder: 5000,
          isActive: false,
        },
      });
      expect(saved.status, payload).toBeLessThan(500);
      if (saved.status === 200)
        expect(saved.body.label).toBe(`Pertanyaan ${payload}`.slice(0, 300));
    }

    expect((await migratorSql`select count(*)::int as n from users`)[0]?.n).toBe(usersBefore);
    expect(
      (await migratorSql`select count(*)::int as n from users where role = 'SUPERADMIN'`)[0]?.n,
    ).toBe(supers);
    // the wildcard characters of a search are literal: "%_%_%" finds nothing, not everything
    const wild = await call('GET', '/users', { cookie, query: { q: '%_%_%', limit: '100' } });
    expect(wild.body.items).toHaveLength(0);
  });

  it('keeps a hostile cursor from reaching the database', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.superadmin);
    for (const cursor of ["'; drop table scorecards; --", 'not-base64!!', 'e30=', '']) {
      const response = await call('GET', '/scorecards', { cookie, query: { cursor, limit: '5' } });
      expect(response.status).toBeLessThan(500);
    }
    expect((await migratorSql`select to_regclass('public.scorecards') as t`)[0]?.t).toBe(
      'scorecards',
    );
  });
});

describe('demo data', () => {
  it('purges what the new features recorded for demo accounts, and nothing else', async () => {
    const real = await world();
    const realCard = await createScorecard(
      db,
      context(real.spv.id),
      actorOf(real.spv),
      { clientUuid: crypto.randomUUID(), outletId: real.outlet.id, answers: fullAnswers() },
      [photo()],
      new Date(),
    );

    const region = await createRegion(db);
    await migratorSql`update regions set is_dummy = true where id = ${region.id}`;
    const outlet = await createOutlet(db, region.id);
    await migratorSql`update outlets set is_dummy = true where id = ${outlet.id}`;
    const spv = await makeUser(db, { role: 'SPV', isDummy: true });
    const dummyCard = await createScorecard(
      db,
      context(spv.id),
      actorOf(spv),
      { clientUuid: crypto.randomUUID(), outletId: outlet.id, answers: fullAnswers() },
      [photo()],
      new Date(),
    );

    const before = await purgeDummy(migratorSql, { dryRun: true });
    expect(before.scorecards ?? 0).toBeGreaterThanOrEqual(0);
    await purgeDummy(migratorSql);
    const [{ n: dummyLeft } = { n: -1 }] =
      await migratorSql`select count(*)::int as n from scorecards where id = ${dummyCard.id}`;
    const [{ n: realLeft } = { n: -1 }] =
      await migratorSql`select count(*)::int as n from scorecards where id = ${realCard.id}`;
    const [{ n: photosLeft } = { n: -1 }] =
      await migratorSql`select count(*)::int as n from scorecard_photos where scorecard_id = ${dummyCard.id}`;
    expect(dummyLeft).toBe(0);
    expect(photosLeft).toBe(0);
    expect(realLeft).toBe(1);
  });
});
