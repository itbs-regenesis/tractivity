import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { newId } from '../../src/server/db/ids';
import {
  auditLog,
  baRegions,
  kpiDefinitions,
  products,
  saleItems,
  sales,
  shifts,
  targets,
  users,
} from '../../src/server/db/schema';
import { makeUser } from './api-helpers';
import {
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  rawSale,
  rawShift,
} from './fixtures';
import { expectDbError, openConnections } from './helpers';

const { appDb: db, migratorDb, appSql, migratorSql } = openConnections();

describe('audit log is append only', () => {
  it('the app role can insert and read but not update, delete or truncate', async () => {
    const id = newId();
    await db.insert(auditLog).values({ id, action: 'test.created', entityType: 'test' });
    expect((await db.select().from(auditLog).where(eq(auditLog.id, id))).length).toBe(1);

    const update = await expectDbError(
      () => appSql`update audit_log set action = 'x' where id = ${id}`,
    );
    expect(update.code).toBe('42501'); // insufficient_privilege
    const del = await expectDbError(() => appSql`delete from audit_log where id = ${id}`);
    expect(del.code).toBe('42501');
    const truncate = await expectDbError(() => appSql`truncate audit_log`);
    expect(truncate.code).toBe('42501');
  });

  it('a trigger stops even the schema owner', async () => {
    const id = newId();
    await migratorDb.insert(auditLog).values({ id, action: 'test.owner', entityType: 'test' });
    const update = await expectDbError(
      () => migratorSql`update audit_log set action = 'x' where id = ${id}`,
    );
    expect(update.message).toContain('APPEND_ONLY');
    const del = await expectDbError(() => migratorSql`delete from audit_log where id = ${id}`);
    expect(del.message).toContain('APPEND_ONLY');
    const truncate = await expectDbError(() => migratorSql`truncate audit_log`);
    expect(truncate.message).toContain('APPEND_ONLY');
  });

  it('the purge switch lets the owner delete rows, and nobody else', async () => {
    const id = newId();
    await migratorDb.insert(auditLog).values({ id, action: 'test.purge', entityType: 'test' });
    await migratorSql.begin(async (tx) => {
      await tx`select set_config('app.allow_purge', 'on', true)`;
      await tx`delete from audit_log where id = ${id}`;
    });
    expect((await migratorDb.select().from(auditLog).where(eq(auditLog.id, id))).length).toBe(0);
    // outside that transaction the switch is off again
    const again = await expectDbError(
      () => migratorSql`delete from audit_log where action = 'test.owner'`,
    );
    expect(again.message).toContain('APPEND_ONLY');
  });
});

describe('sales and their items are never edited or deleted', () => {
  async function setup() {
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const [p1] = await createProducts(db, 1);
    const shiftId = await rawShift(db, { baId: ba.id, outletId: outlet.id, date: '2026-09-01' });
    const saleId = await rawSale(db, {
      shiftId,
      baId: ba.id,
      outletId: outlet.id,
      date: '2026-09-01',
      at: new Date('2026-09-01T04:00:00Z'),
      items: [[p1 as string, 2]],
    });
    return { ba, saleId, shiftId, productId: p1 as string };
  }

  it('sale items cannot change at all', async () => {
    const { saleId } = await setup();
    expect(
      (await expectDbError(() => appSql`update sale_items set qty = 9 where sale_id = ${saleId}`))
        .code,
    ).toBe('42501');
    expect(
      (await expectDbError(() => appSql`delete from sale_items where sale_id = ${saleId}`)).code,
    ).toBe('42501');
    expect(
      (
        await expectDbError(
          () => migratorSql`update sale_items set qty = 9 where sale_id = ${saleId}`,
        )
      ).message,
    ).toContain('APPEND_ONLY');
  });

  it('a sale can be voided once, with all three void fields together', async () => {
    const { ba, saleId } = await setup();
    await db
      .update(sales)
      .set({ voidedAt: new Date(), voidReason: 'salah', voidedBy: ba.id })
      .where(eq(sales.id, saleId));
    const [row] = await db.select().from(sales).where(eq(sales.id, saleId));
    expect(row?.voidedAt).not.toBeNull();
    const again = await expectDbError(
      () => appSql`update sales set void_reason = 'lain' where id = ${saleId}`,
    );
    expect(again.message).toContain('a voided sale cannot change');
  });

  it('half a void is refused', async () => {
    const { saleId } = await setup();
    const err = await expectDbError(
      () => appSql`update sales set voided_at = now() where id = ${saleId}`,
    );
    expect(err.constraint).toBe('sales_void_chk');
  });

  it('nothing else on a sale can be changed', async () => {
    const { saleId, ba } = await setup();
    for (const change of [
      appSql`update sales set business_date = '2026-09-02' where id = ${saleId}`,
      appSql`update sales set ba_id = ${ba.id}, created_by = ${ba.id}, occurred_at = now() where id = ${saleId}`,
      appSql`update sales set client_time = now() where id = ${saleId}`,
    ]) {
      const err = await expectDbError(() => change);
      expect(err.message).toContain('only the void fields');
    }
  });

  it('sales cannot be deleted, not even by the owner', async () => {
    const { saleId } = await setup();
    expect((await expectDbError(() => appSql`delete from sales where id = ${saleId}`)).code).toBe(
      '42501',
    );
    expect(
      (await expectDbError(() => migratorSql`delete from sales where id = ${saleId}`)).message,
    ).toContain('cannot be deleted');
  });

  it('shifts and stock counts cannot be deleted, and a shift never moves', async () => {
    const { shiftId, ba } = await setup();
    expect((await expectDbError(() => appSql`delete from shifts where id = ${shiftId}`)).code).toBe(
      '42501',
    );
    expect(
      (await expectDbError(() => appSql`delete from stock_counts where shift_id = ${shiftId}`))
        .code,
    ).toBe('42501');
    const other = await createBa(db, ba.regionId);
    const move = await expectDbError(
      () => appSql`update shifts set ba_id = ${other.id} where id = ${shiftId}`,
    );
    expect(move.message).toContain('cannot move');
  });

  it('accounts, KPIs and targets cannot be deleted by the app role', async () => {
    for (const table of ['users', 'kpi_definitions', 'targets', 'regions', 'outlets', 'products']) {
      const err = await expectDbError(() => appSql.unsafe(`delete from ${table} where false`));
      expect(err.code, table).toBe('42501');
    }
  });
});

describe('one day, one outlet, one BA', () => {
  it('a BA has one shift per day and an outlet has one BA per day', async () => {
    const region = await createRegion(db);
    const [o1, o2] = [await createOutlet(db, region.id), await createOutlet(db, region.id)];
    const [a, b] = [await createBa(db, region.id), await createBa(db, region.id)];
    await rawShift(db, { baId: a.id, outletId: (o1 as { id: string }).id, date: '2026-09-02' });

    const sameBa = await expectDbError(() =>
      rawShift(db, { baId: a.id, outletId: (o2 as { id: string }).id, date: '2026-09-02' }),
    );
    expect(sameBa.constraint).toBe('shifts_ba_date_key');
    const sameOutlet = await expectDbError(() =>
      rawShift(db, { baId: b.id, outletId: (o1 as { id: string }).id, date: '2026-09-02' }),
    );
    expect(sameOutlet.constraint).toBe('shifts_outlet_date_key');
    await rawShift(db, { baId: b.id, outletId: (o1 as { id: string }).id, date: '2026-09-03' }); // another day is fine
  });

  it('a closed shift must carry a closing time, an open one must not', async () => {
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const err = await expectDbError(() =>
      db.insert(shifts).values({
        id: newId(),
        baId: ba.id,
        outletId: outlet.id,
        businessDate: '2026-09-04',
        openedAt: new Date(),
        status: 'CLOSED',
      }),
    );
    expect(err.constraint).toBe('shifts_closed_chk');
  });
});

describe('a BA belongs to exactly one region', () => {
  it('a second region for the same BA replaces nothing: the key is the BA', async () => {
    const r1 = await createRegion(db);
    const r2 = await createRegion(db);
    const ba = await createBa(db, r1.id);
    const err = await expectDbError(() =>
      db.insert(baRegions).values({ baId: ba.id, regionId: r2.id }),
    );
    expect(err.code).toBe('23505');
  });

  it('only a BA can have a region', async () => {
    const region = await createRegion(db);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const err = await expectDbError(() =>
      db.insert(baRegions).values({ baId: manager.id, regionId: region.id }),
    );
    expect(err.message).toContain('only a user with role BA');
  });
});

describe('table checks', () => {
  it('rejects a bad role, username, email case and stock quantity', async () => {
    const base = { passwordHash: 'x', fullName: 'Uji' };
    expect(
      (
        await expectDbError(() =>
          db.insert(users).values({ id: newId(), username: 'ok_name', role: 'ADMIN', ...base }),
        )
      ).constraint,
    ).toBe('users_role_chk');
    expect(
      (
        await expectDbError(() =>
          db.insert(users).values({ id: newId(), username: 'Bad Name', role: 'BA', ...base }),
        )
      ).constraint,
    ).toBe('users_username_format_chk');
    expect(
      (
        await expectDbError(() =>
          db
            .insert(users)
            .values({ id: newId(), username: 'okname1', email: 'A@B.id', role: 'BA', ...base }),
        )
      ).constraint,
    ).toBe('users_email_lower_chk');
  });

  it('keeps usernames and emails unique, and outlet and region names unique ignoring case', async () => {
    const a = await makeUser(db, { role: 'BA', email: `dup${newId().slice(0, 8)}@x.id` });
    const dupUser = await expectDbError(() =>
      db.insert(users).values({
        id: newId(),
        username: a.username,
        role: 'BA',
        passwordHash: 'x',
        fullName: 'Uji',
      }),
    );
    expect(dupUser.constraint).toBe('users_username_key');
    const region = await createRegion(db, 'Wilayah Unik Uji');
    expect((await expectDbError(() => createRegion(db, 'WILAYAH UNIK UJI'))).constraint).toBe(
      'regions_name_key',
    );
    await createOutlet(db, region.id, { name: 'Outlet Unik Uji' });
    expect(
      (await expectDbError(() => createOutlet(db, region.id, { name: 'outlet unik uji' })))
        .constraint,
    ).toBe('outlets_name_key');
  });

  it('checks outlet hours, product channel and prices', async () => {
    const region = await createRegion(db);
    expect(
      (await expectDbError(() => createOutlet(db, region.id, { opensAt: '25:00' }))).constraint,
    ).toBe('outlets_hours_chk');
    expect(
      (
        await expectDbError(() =>
          db.insert(products).values({
            id: newId(),
            range: 'X',
            name: `P${newId()}`,
            guardianName: `G${newId()}`,
            channel: 'GROSIR',
          }),
        )
      ).constraint,
    ).toBe('products_channel_chk');
    expect(
      (
        await expectDbError(() =>
          db.insert(products).values({
            id: newId(),
            range: 'X',
            name: `P${newId()}`,
            guardianName: `G${newId()}`,
            channel: 'RETAIL',
            rrpIdr: -1,
          }),
        )
      ).constraint,
    ).toBe('products_rrp_chk');
  });

  it('refuses a zero or negative stock quantity row and a zero item quantity', async () => {
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const [p] = await createProducts(db, 1);
    const shiftId = await rawShift(db, { baId: ba.id, outletId: outlet.id, date: '2026-09-05' });
    const saleId = await rawSale(db, {
      shiftId,
      baId: ba.id,
      outletId: outlet.id,
      date: '2026-09-05',
      at: new Date(),
      items: [[p as string, 1]],
    });
    expect(
      (
        await expectDbError(() =>
          db.insert(saleItems).values({ id: newId(), saleId, productId: p as string, qty: 0 }),
        )
      ).constraint,
    ).toBe('sale_items_qty_chk');
    expect(
      (
        await expectDbError(
          () =>
            migratorSql`insert into stock_counts (shift_id, kind, product_id, qty) values (${shiftId}, 'BUKA', ${p as string}, -1)`,
        )
      ).constraint,
    ).toBe('stock_counts_qty_chk');
  });
});

describe('KPI and target versions never overlap', () => {
  const kpiRow = (
    seriesId: string,
    createdBy: string,
    validFrom: string,
    validTo: string | null,
  ) => ({
    id: newId(),
    seriesId,
    name: 'Uji',
    metric: 'unit_terjual',
    period: 'MONTHLY',
    validFrom,
    validTo,
    createdBy,
  });

  it('two versions of one KPI cannot cover the same day, but may touch (valid_to is exclusive)', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const series = newId();
    await db.insert(kpiDefinitions).values(kpiRow(series, manager.id, '2026-01-01', '2026-06-01'));
    await db.insert(kpiDefinitions).values(kpiRow(series, manager.id, '2026-06-01', null));
    const overlap = await expectDbError(() =>
      db.insert(kpiDefinitions).values(kpiRow(series, manager.id, '2026-05-31', '2026-06-02')),
    );
    expect(overlap.code).toBe('23P01');
  });

  it('only one open ended version per KPI', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const series = newId();
    await db.insert(kpiDefinitions).values(kpiRow(series, manager.id, '2026-01-01', null));
    const second = await expectDbError(() =>
      db.insert(kpiDefinitions).values(kpiRow(series, manager.id, '2026-03-01', null)),
    );
    expect(['23505', '23P01']).toContain(second.code);
  });

  it('a per SKU KPI needs exactly one of product or range, other KPIs none', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const base = {
      ...kpiRow(newId(), manager.id, '2026-01-01', null),
      metric: 'unit_terjual_per_sku',
    };
    expect((await expectDbError(() => db.insert(kpiDefinitions).values(base))).constraint).toBe(
      'kpi_definitions_filter_chk',
    );
    await db.insert(kpiDefinitions).values({ ...base, productRange: 'BARIESUN' });
    const both = {
      ...base,
      id: newId(),
      seriesId: newId(),
      productRange: 'AGE',
      productId: (await createProducts(db, 1))[0] as string,
    };
    expect((await expectDbError(() => db.insert(kpiDefinitions).values(both))).constraint).toBe(
      'kpi_definitions_filter_chk',
    );
    const plainWithFilter = {
      ...base,
      id: newId(),
      seriesId: newId(),
      metric: 'unit_terjual',
      productRange: 'AGE',
    };
    expect(
      (await expectDbError(() => db.insert(kpiDefinitions).values(plainWithFilter))).constraint,
    ).toBe('kpi_definitions_filter_chk');
  });

  it('the same target subject cannot have two versions on one day', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const series = newId();
    const t = (validFrom: string, validTo: string | null) => ({
      id: newId(),
      seriesId: series,
      scope: 'ALL',
      value: 10,
      validFrom,
      validTo,
      createdBy: manager.id,
    });
    await db.insert(targets).values(t('2026-01-01', '2026-06-01'));
    await db.insert(targets).values(t('2026-06-01', null));
    expect((await expectDbError(() => db.insert(targets).values(t('2026-03-01', null)))).code).toBe(
      '23P01',
    );
  });

  it('a target scope must match its subject, and values must be positive', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const base = {
      id: newId(),
      seriesId: newId(),
      validFrom: '2026-01-01',
      createdBy: manager.id,
      value: 5,
    };
    expect(
      (await expectDbError(() => db.insert(targets).values({ ...base, scope: 'BA' }))).constraint,
    ).toBe('targets_scope_subject_chk');
    expect(
      (
        await expectDbError(() =>
          db.insert(targets).values({ ...base, id: newId(), scope: 'ALL', baId: manager.id }),
        )
      ).constraint,
    ).toBe('targets_scope_subject_chk');
    expect(
      (
        await expectDbError(() =>
          db.insert(targets).values({ ...base, id: newId(), scope: 'ALL', value: 0 }),
        )
      ).constraint,
    ).toBe('targets_value_chk');
    expect(
      (
        await expectDbError(() =>
          db
            .insert(targets)
            .values({ ...base, id: newId(), scope: 'ALL', rangeStart: '2026-01-01' }),
        )
      ).constraint,
    ).toBe('targets_range_chk');
  });
});
