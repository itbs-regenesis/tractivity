import { randomBytes } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { onTestFinished, vi } from 'vitest';
import { businessDateOf } from '../../src/domain/dates';
import type { RequestContext } from '../../src/server/audit/audit';
import type { Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import {
  baRegions,
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  stockCounts,
} from '../../src/server/db/schema';
import { type OpenShiftInput, openShift } from '../../src/server/services/shifts';
import type { Actor } from '../../src/server/services/users';
import { makeUser, type TestUser } from './api-helpers';

const suffix = () => randomBytes(4).toString('hex');

export const context = (actorUserId: string | null = null): RequestContext => ({
  requestId: 'test',
  ip: null,
  actorUserId,
});

export const actorOf = (user: Pick<TestUser, 'id' | 'role'>): Actor => ({
  id: user.id,
  role: user.role,
});

export async function createRegion(db: Db, name = `Wilayah ${suffix()}`) {
  const id = newId();
  await db.insert(regions).values({ id, name });
  return { id, name };
}

export async function createOutlet(
  db: Db,
  regionId: string,
  extra: {
    name?: string;
    guardianName?: string;
    opensAt?: string | null;
    closesAt?: string | null;
    isActive?: boolean;
  } = {},
) {
  const id = newId();
  const name = extra.name ?? `Outlet ${suffix()}`;
  await db.insert(outlets).values({
    id,
    regionId,
    name,
    guardianName: extra.guardianName ?? name,
    city: 'Jakarta',
    opensAt: extra.opensAt ?? null,
    closesAt: extra.closesAt ?? null,
    isActive: extra.isActive ?? true,
  });
  return { id, name };
}

/** A DA account that belongs to a region. */
export async function createBa(
  db: Db,
  regionId: string,
  options: Parameters<typeof makeUser>[1] = {},
) {
  const user = await makeUser(db, { ...options, role: 'BA' });
  await db.insert(baRegions).values({ baId: user.id, regionId });
  return { ...user, regionId };
}

/** New active products with unique names. */
export async function createProducts(
  db: Db,
  count: number,
  range = `R${suffix()}`,
): Promise<string[]> {
  const ids = Array.from({ length: count }, () => newId());
  await db.insert(products).values(
    ids.map((id, i) => ({
      id,
      range,
      name: `Produk ${suffix()}`,
      guardianName: `GUARD PRODUK ${suffix()}`,
      channel: 'RETAIL',
      sortOrder: (i + 1) * 10,
    })),
  );
  return ids;
}

export async function activeProductIds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.isActive, true));
  return rows.map((r) => r.id);
}

/**
 * For a test that steps minutes or hours back from now: just after midnight in Jakarta that lands on
 * the day before, and the test fails for a reason that has nothing to do with the app. Only Date is
 * faked (midday of today), so timers and the database work as usual. Undone when the test ends.
 */
export function pinToMidday(): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${businessDateOf(new Date())}T05:00:00Z`));
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/**
 * The catalog is shared by every integration file and a count list holds at most 500 lines (every
 * active product). A file that opens work days through the API parks what earlier files left active,
 * and gives it back when it is done. Files run one after another, so nobody else sees the gap.
 */
export async function parkCatalog(db: Db): Promise<() => Promise<void>> {
  const ids = await activeProductIds(db);
  if (ids.length === 0) return async () => {};
  await db.update(products).set({ isActive: false }).where(inArray(products.id, ids));
  return async () => {
    await db.update(products).set({ isActive: true }).where(inArray(products.id, ids));
  };
}

/** A complete stock count: every active product, same quantity (or a function of its position). */
export async function allCounts(db: Db, qty: number | ((index: number) => number) = 6) {
  const ids = await activeProductIds(db);
  return ids.map((productId, i) => ({ productId, qty: typeof qty === 'number' ? qty : qty(i) }));
}

export async function open(
  db: Db,
  ba: TestUser,
  outletId: string,
  options: { now?: Date; qty?: number; clientTime?: Date; clientUuid?: string } = {},
) {
  const input: OpenShiftInput = {
    clientUuid: options.clientUuid ?? crypto.randomUUID(),
    outletId,
    clientTime: options.clientTime,
    counts: await allCounts(db, options.qty ?? 6),
  };
  return openShift(db, context(ba.id), actorOf(ba), input, options.now ?? new Date());
}

/** Inserts a shift straight into the table, for history that the services would refuse. */
export async function rawShift(
  db: Db,
  input: {
    baId: string;
    outletId: string;
    date: string;
    status?: 'OPEN' | 'CLOSED';
    opening?: Array<[string, number]>;
    closing?: Array<[string, number]>;
  },
) {
  const id = newId();
  const opened = new Date(`${input.date}T03:00:00Z`);
  const status = input.status ?? 'CLOSED';
  await db.insert(shifts).values({
    id,
    baId: input.baId,
    outletId: input.outletId,
    businessDate: input.date,
    openedAt: opened,
    status,
    closedAt: status === 'CLOSED' ? new Date(`${input.date}T14:00:00Z`) : null,
  });
  const counts = [
    ...(input.opening ?? []).map(([productId, qty]) => ({
      shiftId: id,
      kind: 'BUKA',
      productId,
      qty,
    })),
    ...(input.closing ?? []).map(([productId, qty]) => ({
      shiftId: id,
      kind: 'TUTUP',
      productId,
      qty,
    })),
  ];
  if (counts.length > 0) await db.insert(stockCounts).values(counts);
  return id;
}

/** Inserts a sale straight into the table with a chosen time. */
export async function rawSale(
  db: Db,
  input: {
    shiftId: string;
    baId: string;
    outletId: string;
    date: string;
    at: Date;
    items: Array<[string, number]>;
    voided?: boolean;
    voidReason?: string;
    clientTime?: Date | null;
  },
) {
  const id = newId();
  await db.insert(sales).values({
    id,
    clientUuid: crypto.randomUUID(),
    shiftId: input.shiftId,
    baId: input.baId,
    outletId: input.outletId,
    businessDate: input.date,
    serverTime: input.at,
    clientTime: input.clientTime ?? null,
    occurredAt: input.at,
    createdBy: input.baId,
    ...(input.voided && {
      voidedAt: input.at,
      voidReason: input.voidReason ?? 'uji',
      voidedBy: input.baId,
    }),
  });
  await db
    .insert(saleItems)
    .values(input.items.map(([productId, qty]) => ({ id: newId(), saleId: id, productId, qty })));
  return id;
}
