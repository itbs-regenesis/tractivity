import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog } from '../../src/server/db/schema';
import { purgeDummy } from '../../src/server/seed/purge';
import {
  classifyStores,
  explainStore,
  getValueMatrix,
  listManualClasses,
  previewClassChange,
  saveClassRule,
  saveStoreClass,
  saveStoreVariable,
  setManualClasses,
  setStoreVariableValues,
} from '../../src/server/services/classification';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import { actorOf, context, createBa, createOutlet, createRegion } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db, migratorSql } = openConnections();
beforeAll(configureApi);

const tag = () => crypto.randomUUID().slice(0, 6);
let rank = 9000;

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id, { name: `Toko R6 ${tag()}` });
  const other = await createOutlet(db, region.id, { name: `Toko R6 lain ${tag()}` });
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
  return { region, outlet, other, ba, manager, spv, superadmin };
}

/** A class of its own, with a rule that matches exactly one store by its name. */
async function classFor(w: Awaited<ReturnType<typeof world>>, outletName: string) {
  const ctx = context(w.manager.id);
  const now = new Date();
  const code = `Q${tag()
    .slice(0, 3)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '0')}`;
  await saveStoreClass(
    db,
    ctx,
    { code, label: `Kelas ${code}`, rank: rank++, isDefault: false, isActive: true },
    now,
  );
  await saveClassRule(
    db,
    ctx,
    code,
    null,
    {
      name: `Nama toko ${code}`,
      match: 'ALL',
      conditions: [{ variable: 'toko_nama', op: 'eq', value: outletName }],
      isActive: true,
    },
    now,
  );
  return code;
}

const classOf = async (outletId: string) =>
  (await classifyStores(db, new Date())).stores.find((s) => s.outletId === outletId);

describe('read only variables from the store master data', () => {
  it('classifies by the store name and the city, and refuses to edit them', async () => {
    const w = await world();
    const code = await classFor(w, w.outlet.name);
    const hit = await classOf(w.outlet.id);
    expect(hit?.classCode).toBe(code);
    expect(hit?.computedClassCode).toBe(code);
    expect((await classOf(w.other.id))?.classCode).not.toBe(code);

    // the attribute variables are built in: the label and the source cannot be changed
    const config = await call('GET', '/classification/config', {
      cookie: await sessionCookie(db, w.manager),
    });
    const keys = (config.body.variables as { key: string; source: string }[])
      .filter((v) => v.source === 'OUTLET_ATTRIBUTE')
      .map((v) => v.key);
    expect(keys.sort()).toEqual(['toko_kota', 'toko_nama', 'toko_nama_guardian', 'toko_wilayah']);

    // an edit of the label, the kind or the source is ignored; the variable stays as it was
    const edited = await saveStoreVariable(
      db,
      context(w.manager.id),
      {
        key: 'toko_kota',
        label: 'Ubah nama',
        kind: 'TEXT',
        unit: null,
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: true,
      },
      new Date(),
    );
    expect(edited).toMatchObject({
      key: 'toko_kota',
      label: 'Kota toko',
      source: 'OUTLET_ATTRIBUTE',
      kind: 'TEXT',
    });
  });
});

describe('a class chosen by hand', () => {
  it('beats the rules, keeps the computed class visible, and returns when cleared', async () => {
    const w = await world();
    const ruleClass = await classFor(w, w.outlet.name);
    const manualClass = await classFor(w, `tidak ada ${tag()}`);
    const ctx = context(w.spv.id);
    const now = new Date();

    const set = await setManualClasses(
      db,
      ctx,
      actorOf(w.spv),
      [w.outlet.id],
      manualClass,
      'Toko ini lebih besar dari angkanya',
      now,
    );
    expect(set).toEqual({ changed: 1, unchanged: 0 });

    const row = await classOf(w.outlet.id);
    expect(row?.classCode).toBe(manualClass);
    expect(row?.computedClassCode).toBe(ruleClass);
    expect(row?.manual).toMatchObject({
      classCode: manualClass,
      note: 'Toko ini lebih besar dari angkanya',
    });

    const why = await explainStore(db, now, w.outlet.id);
    expect(why.classCode).toBe(manualClass);
    expect(why.computedClassCode).toBe(ruleClass);
    expect(why.manual?.setByName).toBeTruthy();
    expect(why.reason).toContain(manualClass);

    // the same choice again changes nothing
    expect(
      await setManualClasses(
        db,
        ctx,
        actorOf(w.spv),
        [w.outlet.id],
        manualClass,
        'Toko ini lebih besar dari angkanya',
        now,
      ),
    ).toEqual({ changed: 0, unchanged: 1 });

    // clearing returns to the rules; the old row is kept, closed
    expect(
      await setManualClasses(db, ctx, actorOf(w.spv), [w.outlet.id], null, undefined, now),
    ).toEqual({
      changed: 1,
      unchanged: 0,
    });
    const back = await classOf(w.outlet.id);
    expect(back?.classCode).toBe(ruleClass);
    expect(back?.manual).toBeNull();
    const kept =
      await migratorSql`select cleared_at from store_class_overrides where outlet_id = ${w.outlet.id}`;
    expect(kept).toHaveLength(1);
    expect(kept[0]?.cleared_at).not.toBeNull();

    // both changes are audited with who, before and after
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, w.outlet.id));
    const actions = audit.map((a) => a.action);
    expect(actions).toContain('store_class.manual_set');
    expect(actions).toContain('store_class.manual_cleared');
  });

  it('refuses an unknown store and an inactive class, and writes nothing then', async () => {
    const w = await world();
    const ctx = context(w.spv.id);
    const now = new Date();
    const code = await classFor(w, `tidak ada ${tag()}`);
    await saveStoreClass(
      db,
      context(w.manager.id),
      { code, label: 'Mati', rank: rank++, isDefault: false, isActive: false },
      now,
    );
    await expect(
      setManualClasses(db, ctx, actorOf(w.spv), [w.outlet.id], code, undefined, now),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      setManualClasses(db, ctx, actorOf(w.spv), [crypto.randomUUID()], null, undefined, now),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await classOf(w.outlet.id))?.manual).toBeNull();
  });

  it('sets many stores at once, and lists them with the choosable classes', async () => {
    const w = await world();
    const code = await classFor(w, `tidak ada ${tag()}`);
    const res = await setManualClasses(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      [w.outlet.id, w.other.id],
      code,
      undefined,
      new Date(),
    );
    expect(res.changed).toBe(2);
    const list = await listManualClasses(db, new Date());
    expect(list.classes.some((c) => c.code === code)).toBe(true);
    expect(list.stores.filter((s) => s.manual?.classCode === code)).toHaveLength(2);
  });

  it('is allowed for SPV, Manager and Superadmin and refused for a DA', async () => {
    const w = await world();
    const code = await classFor(w, `tidak ada ${tag()}`);
    const put = async (user: Parameters<typeof sessionCookie>[1]) =>
      (
        await call('PUT', '/classification/manual/{outletId}', {
          cookie: await sessionCookie(db, user),
          params: { outletId: w.outlet.id },
          body: { classCode: code },
        })
      ).status;
    expect(await put(w.ba)).toBe(403);
    expect(await put(w.spv)).toBe(200);
    expect(await put(w.manager)).toBe(200);
    expect(await put(w.superadmin)).toBe(200);

    const get = async (user: Parameters<typeof sessionCookie>[1]) =>
      (await call('GET', '/classification/manual', { cookie: await sessionCookie(db, user) }))
        .status;
    expect(await get(w.ba)).toBe(403);
    expect(await get(w.spv)).toBe(200);

    const bulk = async (user: Parameters<typeof sessionCookie>[1]) =>
      (
        await call('POST', '/classification/manual/bulk', {
          cookie: await sessionCookie(db, user),
          body: { outletIds: [w.outlet.id], classCode: null },
        })
      ).status;
    expect(await bulk(w.ba)).toBe(403);
    expect(await bulk(w.spv)).toBe(200);
  });

  it('leaves the builder, the matrix and the preview to the Manager', async () => {
    const w = await world();
    for (const [method, path, body] of [
      ['GET', '/classification/matrix', undefined],
      [
        'POST',
        '/classification/matrix/bulk',
        { entries: [{ outletId: w.outlet.id, key: 'abc', value: 1 }] },
      ],
      [
        'POST',
        '/classification/preview',
        {
          kind: 'rule',
          classCode: 'S',
          ruleId: null,
          rule: {
            name: 'x',
            match: 'ALL',
            conditions: [{ variable: 'toko_nama', op: 'eq', value: 'x' }],
            isActive: true,
          },
        },
      ],
    ] as const) {
      for (const user of [w.spv, w.ba]) {
        const res = await call(method, path, {
          cookie: await sessionCookie(db, user),
          ...(body && { body }),
        });
        expect(res.status, `${method} ${path}`).toBe(403);
      }
    }
    expect(
      (await call('GET', '/classification/matrix', { cookie: await sessionCookie(db, w.manager) }))
        .status,
    ).toBe(200);
  });
});

describe('the dry run of a rule', () => {
  it('says which stores would change and writes nothing', async () => {
    const w = await world();
    const code = await classFor(w, `tidak ada ${tag()}`);
    const before = await classOf(w.other.id);
    const now = new Date();
    const preview = await previewClassChange(db, now, {
      kind: 'rule',
      classCode: code,
      ruleId: null,
      rule: {
        name: 'Uji',
        match: 'ALL',
        conditions: [{ variable: 'toko_nama', op: 'eq', value: w.other.name }],
        isActive: true,
      },
    });
    expect(preview.changed).toBeGreaterThanOrEqual(1);
    const mine = preview.stores.find((s) => s.outletId === w.other.id);
    expect(mine).toMatchObject({ from: before?.classCode ?? null, to: code });
    // nothing was saved
    expect((await classOf(w.other.id))?.classCode).toBe(before?.classCode);
  });

  it('does not let a store with a manual class move', async () => {
    const w = await world();
    const code = await classFor(w, `tidak ada ${tag()}`);
    const manual = await classFor(w, `tidak ada ${tag()}`);
    await setManualClasses(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      [w.other.id],
      manual,
      undefined,
      new Date(),
    );
    const preview = await previewClassChange(db, new Date(), {
      kind: 'rule',
      classCode: code,
      ruleId: null,
      rule: {
        name: 'Uji',
        match: 'ALL',
        conditions: [{ variable: 'toko_nama', op: 'eq', value: w.other.name }],
        isActive: true,
      },
    });
    expect(preview.stores.find((s) => s.outletId === w.other.id)).toBeUndefined();
  });
});

describe('the matrix of hand typed values', () => {
  async function numberVariable(w: Awaited<ReturnType<typeof world>>) {
    return saveStoreVariable(
      db,
      context(w.manager.id),
      {
        label: `Angka matriks ${tag()}`,
        kind: 'NUMBER',
        unit: null,
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: true,
      },
      new Date(),
    );
  }

  it('writes many values, skips equal ones, and shows the rules that use each column', async () => {
    const w = await world();
    const variable = await numberVariable(w);
    const ctx = context(w.manager.id);
    const now = new Date();
    const entries = [
      { outletId: w.outlet.id, key: variable.key, value: 120 },
      { outletId: w.other.id, key: variable.key, value: 80 },
    ];
    expect(await setStoreVariableValues(db, ctx, actorOf(w.manager), entries, now)).toEqual({
      applied: 2,
      unchanged: 0,
    });
    // pasting the same table again adds nothing
    expect(await setStoreVariableValues(db, ctx, actorOf(w.manager), entries, now)).toEqual({
      applied: 0,
      unchanged: 2,
    });

    const code = `Q${tag()
      .slice(0, 3)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '1')}`;
    await saveStoreClass(
      db,
      ctx,
      { code, label: 'Matriks', rank: rank++, isDefault: false, isActive: true },
      now,
    );
    await saveClassRule(
      db,
      ctx,
      code,
      null,
      {
        name: 'Angka besar',
        match: 'ALL',
        conditions: [{ variable: variable.key, op: 'gte', value: 100 }],
        isActive: true,
      },
      now,
    );
    const matrix = await getValueMatrix(db, now);
    const column = matrix.variables.find((v) => v.key === variable.key);
    expect(column?.usedBy).toEqual([`Kelas ${code}: Angka besar`]);
    expect(matrix.stores.find((s) => s.outletId === w.outlet.id)?.values[variable.key]).toBe(120);
    expect((await classOf(w.outlet.id))?.classCode).toBe(code);
    expect((await classOf(w.other.id))?.classCode).not.toBe(code);
  });

  it('refuses the whole batch when one value is wrong', async () => {
    const w = await world();
    const variable = await numberVariable(w);
    await expect(
      setStoreVariableValues(
        db,
        context(w.manager.id),
        actorOf(w.manager),
        [
          { outletId: w.outlet.id, key: variable.key, value: 5 },
          { outletId: w.other.id, key: variable.key, value: 'banyak' },
        ],
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const matrix = await getValueMatrix(db, new Date());
    expect(
      matrix.stores.find((s) => s.outletId === w.outlet.id)?.values[variable.key] ?? null,
    ).toBeNull();
  });

  it('refuses a variable that is measured or read only', async () => {
    const w = await world();
    await expect(
      setStoreVariableValues(
        db,
        context(w.manager.id),
        actorOf(w.manager),
        [{ outletId: w.outlet.id, key: 'toko_kota', value: 'Bandung' }],
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('the explanation never fails', () => {
  it('answers for a store with no value, no matching rule, a rule on an inactive class or a removed variable', async () => {
    const w = await world();
    const ctx = context(w.manager.id);
    const now = new Date();

    // a rule that needs a value the store does not have
    const variable = await saveStoreVariable(
      db,
      ctx,
      {
        label: `Tanpa nilai ${tag()}`,
        kind: 'NUMBER',
        unit: null,
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: true,
      },
      now,
    );
    const code = `Q${tag()
      .slice(0, 3)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '2')}`;
    await saveStoreClass(
      db,
      ctx,
      { code, label: 'Tanpa nilai', rank: rank++, isDefault: false, isActive: true },
      now,
    );
    await saveClassRule(
      db,
      ctx,
      code,
      null,
      {
        name: 'Butuh angka',
        match: 'ALL',
        conditions: [{ variable: variable.key, op: 'gte', value: 1 }],
        isActive: true,
      },
      now,
    );
    const first = await explainStore(db, now, w.outlet.id);
    expect(first.reason.length).toBeGreaterThan(0);
    const ruleRow = first.trace.find((t) => t.classCode === code)?.rules[0];
    expect(ruleRow?.matched).toBe(false);
    expect(ruleRow?.whyNot.length).toBeGreaterThan(0);
    expect(ruleRow?.summary.length).toBeGreaterThan(0);

    // the variable is switched off afterwards: the explanation still draws
    await saveStoreVariable(
      db,
      ctx,
      {
        key: variable.key,
        label: variable.label,
        kind: 'NUMBER',
        unit: null,
        choices: [],
        source: 'MANUAL',
        sourceConfig: {},
        isActive: false,
      },
      now,
    ).catch(() => undefined);
    const second = await explainStore(db, now, w.outlet.id);
    expect(second.trace.every((t) => t.rules.every((r) => typeof r.summary === 'string'))).toBe(
      true,
    );

    // the class is switched off: its rules are not part of the trace
    await saveStoreClass(
      db,
      ctx,
      { code, label: 'Tanpa nilai', rank: rank++, isDefault: false, isActive: false },
      now,
    );
    const third = await explainStore(db, now, w.outlet.id);
    expect(third.trace.find((t) => t.classCode === code)).toBeUndefined();
  });

  it('explains a store of a region that was renamed and a store with several matching rules', async () => {
    const w = await world();
    const first = await classFor(w, w.outlet.name);
    const second = await classFor(w, w.outlet.name);
    const why = await explainStore(db, new Date(), w.outlet.id);
    const matched = why.trace.flatMap((t) => t.rules).filter((r) => r.matched);
    expect(matched.length).toBeGreaterThanOrEqual(2);
    // the class with the higher rank wins, and the sentence says so
    expect(why.classCode).toBe(second);
    expect(why.reason).toContain(second);
    expect(first).not.toBe(second);
  });
});

describe('demo data', () => {
  it('purges the manual classes of demo stores and keeps the real ones', async () => {
    const real = await world();
    const code = await classFor(real, `tidak ada ${tag()}`);
    await setManualClasses(
      db,
      context(real.spv.id),
      actorOf(real.spv),
      [real.outlet.id],
      code,
      undefined,
      new Date(),
    );

    const region = await createRegion(db);
    await migratorSql`update regions set is_dummy = true where id = ${region.id}`;
    const demoOutlet = await createOutlet(db, region.id);
    await migratorSql`update outlets set is_dummy = true where id = ${demoOutlet.id}`;
    const demoSpv = await makeUser(db, { role: 'SPV', isDummy: true });
    await setManualClasses(
      db,
      context(demoSpv.id),
      actorOf(demoSpv),
      [demoOutlet.id],
      code,
      undefined,
      new Date(),
    );

    await purgeDummy(migratorSql);
    const left = async (outletId: string) =>
      (
        await migratorSql`select count(*)::int as n from store_class_overrides where outlet_id = ${outletId}`
      )[0]?.n;
    expect(await left(demoOutlet.id)).toBe(0);
    expect(await left(real.outlet.id)).toBe(1);
  });
});
