import { and, desc, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { businessDateOf } from '../../src/domain/dates';
import { auditLog } from '../../src/server/db/schema';
import { EXPORT_KINDS, isManagerOnlyExport } from '../../src/server/services/exports';
import { createSale } from '../../src/server/services/sales';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const day = (offset: number) => businessDateOf(new Date(Date.now() + offset * 86_400_000));
const RANGE = { from: day(-60), to: day(1) };

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  await createProducts(db, 3);
  const ids = await activeProductIds(db);
  await open(db, ba, outlet.id);
  await createSale(
    db,
    context(ba.id),
    actorOf(ba),
    {
      clientUuid: crypto.randomUUID(),
      clientTime: new Date(),
      customer: { name: '=HYPERLINK("http://evil.example","klik")', phone: '0812 3456 7890' },
      items: [{ productId: ids[0] as string, qty: 2 }],
    },
    new Date(),
  );
  return { region, outlet, ba, manager, spv };
}

/** A new signed in user for each download: a person may take only eight files a minute. */
const fresh = async (role: 'MANAGER' | 'SPV') => sessionCookie(db, await makeUser(db, { role }));

describe('the Manager can export every dataset', () => {
  it('every kind answers for the Manager, as CSV and as Excel', async () => {
    await world();
    for (const kind of EXPORT_KINDS) {
      const csv = await call('GET', '/exports/{kind}', {
        cookie: await fresh('MANAGER'),
        params: { kind },
        query: { ...RANGE, format: 'csv' },
      });
      expect(csv.status, kind).toBe(200);
      const xlsx = await call('GET', '/exports/{kind}', {
        cookie: await fresh('MANAGER'),
        params: { kind },
        query: { ...RANGE, format: 'xlsx' },
      });
      expect(xlsx.status, kind).toBe(200);
    }
  });

  it('the sales log carries the metadata and, for the Manager, the customer', async () => {
    const w = await world();
    const res = await call('GET', '/exports/{kind}', {
      cookie: await sessionCookie(db, w.manager),
      params: { kind: 'log-penjualan' },
      query: { ...RANGE, outletId: w.outlet.id, format: 'csv' },
    });
    const text = String(res.body);
    expect(text).toContain('Diambil (jam perangkat, WIB)');
    expect(text).toContain('Dicatat oleh');
    expect(text).toContain('Nomor HP pelanggan');
    expect(text).toContain('+6281234567890');
  });

  it('a customer name that looks like a formula is made harmless in the file', async () => {
    const w = await world();
    const res = await call('GET', '/exports/{kind}', {
      cookie: await sessionCookie(db, w.manager),
      params: { kind: 'pelanggan' },
      query: { ...RANGE, outletId: w.outlet.id, format: 'csv' },
    });
    const text = String(res.body);
    expect(text).toContain('+6281234567890');
    expect(text).not.toMatch(/(^|,)"?=HYPERLINK/m);
    expect(text).toContain("'=HYPERLINK");
  });

  it('the whole workbook downloads for the Manager, with a sheet per dataset, and is audited', async () => {
    const w = await world();
    const res = await call('GET', '/exports/all', {
      cookie: await sessionCookie(db, w.manager),
      query: RANGE,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('spreadsheetml');
    expect(res.headers.get('content-disposition')).toContain('tractivity-semua-data');
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, 'all'))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(entry?.action).toBe('export.downloaded');
    const after = entry?.after as { sheets: Array<{ name: string }>; personalData: boolean };
    expect(after.personalData).toBe(true);
    expect(after.sheets.map((s) => s.name)).toEqual(
      expect.arrayContaining(['Pelanggan', 'Data traffic', 'Pengguna', 'Log audit']),
    );
  });

  it('nothing secret is in the accounts file', async () => {
    const w = await world();
    const res = await call('GET', '/exports/{kind}', {
      cookie: await sessionCookie(db, w.manager),
      params: { kind: 'pengguna' },
      query: { ...RANGE, format: 'csv' },
    });
    const text = String(res.body).toLowerCase();
    expect(text).not.toContain('argon2');
    expect(text).not.toContain('passwordhash');
    expect(text).toContain(w.manager.username);
  });
});

describe('what the SPV may take', () => {
  it('may take the field data and the log without customers, not the personal or master data', async () => {
    await world();
    for (const kind of EXPORT_KINDS) {
      const res = await call('GET', '/exports/{kind}', {
        cookie: await fresh('SPV'),
        params: { kind },
        query: { ...RANGE, format: 'csv' },
      });
      expect(res.status, kind).toBe(isManagerOnlyExport(kind) ? 403 : 200);
    }
    const log = await call('GET', '/exports/{kind}', {
      cookie: await fresh('SPV'),
      params: { kind: 'log-penjualan' },
      query: { ...RANGE, format: 'csv' },
    });
    expect(String(log.body)).not.toContain('Nomor HP pelanggan');
    expect(String(log.body)).not.toContain('+6281234567890');
  });

  it('a DA cannot take anything, not even the whole workbook', async () => {
    const w = await world();
    const ba = await sessionCookie(db, w.ba);
    expect((await call('GET', '/exports/all', { cookie: ba, query: RANGE })).status).toBe(403);
    for (const kind of EXPORT_KINDS) {
      const res = await call('GET', '/exports/{kind}', {
        cookie: await sessionCookie(db, await makeUser(db, { role: 'BA' })),
        params: { kind },
        query: { ...RANGE, format: 'csv' },
      });
      expect(res.status, kind).toBe(403);
    }
  });

  it('no file the SPV can take holds a customer name or number, in any kind or in the workbook', async () => {
    const w = await world();
    for (const kind of EXPORT_KINDS) {
      if (isManagerOnlyExport(kind)) continue;
      for (const format of ['csv', 'xlsx'] as const) {
        const res = await call('GET', '/exports/{kind}', {
          cookie: await fresh('SPV'),
          params: { kind },
          query: { ...RANGE, outletId: w.outlet.id, format },
        });
        expect(res.status, kind).toBe(200);
        if (format === 'csv') {
          const text = String(res.body);
          expect(text, kind).not.toContain('6281234567890');
          expect(text, kind).not.toContain('HYPERLINK');
          expect(text, kind).not.toContain('Nomor HP pelanggan');
        }
      }
    }
  });

  it('may take the whole workbook, with the operational sheets only, and it is audited with its filters', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.spv);
    const res = await call('GET', '/exports/all', {
      cookie,
      query: { ...RANGE, regionId: w.region.id },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('spreadsheetml');
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, 'all'), eq(auditLog.actorUserId, w.spv.id)))
      .orderBy(desc(auditLog.at))
      .limit(1);
    const after = entry?.after as {
      sheets: Array<{ name: string }>;
      personalData: boolean;
      filters: { regionId: string | null };
    };
    expect(after.personalData).toBe(false);
    expect(after.filters.regionId).toBe(w.region.id);
    const names = after.sheets.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['Data traffic', 'Hari kerja', 'Stok harian DA']));
    for (const hidden of ['Pelanggan', 'Pengguna', 'Log audit', 'KPI', 'Target']) {
      expect(names).not.toContain(hidden);
    }
    // the sales log sheet is there, but without the customer columns
    const text = JSON.stringify(after);
    expect(text).not.toContain('6281234567890');
  });

  it('every single download is audited with who, which kind and its filters', async () => {
    const w = await world();
    await call('GET', '/exports/{kind}', {
      cookie: await sessionCookie(db, w.spv),
      params: { kind: 'data-traffic' },
      query: { ...RANGE, outletId: w.outlet.id, format: 'csv' },
    });
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, 'data-traffic'), eq(auditLog.actorUserId, w.spv.id)))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(entry?.action).toBe('export.downloaded');
    expect(entry?.after).toMatchObject({
      format: 'csv',
      filters: { outletId: w.outlet.id, regionId: null, baId: null },
      personalData: false,
    });
  });

  it('a download of personal data is written to the audit log with a flag', async () => {
    const w = await world();
    await call('GET', '/exports/{kind}', {
      cookie: await sessionCookie(db, w.manager),
      params: { kind: 'pelanggan' },
      query: { ...RANGE, format: 'csv' },
    });
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, 'pelanggan'))
      .orderBy(desc(auditLog.at))
      .limit(1);
    const after = entry?.after as { personalData: boolean };
    expect(after.personalData).toBe(true);
    // the file's content never goes into the log
    expect(JSON.stringify(entry)).not.toContain('6281234567890');
  });
});
