import { describe, expect, it } from 'vitest';
import { parseBusinessDate } from '../../src/domain/dates';
import { nextReceiptNo } from '../../src/server/sales/receipt';
import { createOutlet, openConnections } from './helpers';

const { appDb: db, migratorSql } = openConnections();

const today = parseBusinessDate('2026-10-09');
const tomorrow = parseBusinessDate('2026-10-10');

describe('receipt numbers', () => {
  it('count up per outlet per business day in the documented format', async () => {
    const { id, code } = await createOutlet(db);
    const first = await db.transaction((tx) => nextReceiptNo(tx, id, today));
    const second = await db.transaction((tx) => nextReceiptNo(tx, id, today));
    expect(first).toBe(`${code}-261009-0001`);
    expect(second).toBe(`${code}-261009-0002`);
  });

  it('restart on a new business day and are independent between outlets', async () => {
    const a = await createOutlet(db);
    const b = await createOutlet(db);
    await db.transaction((tx) => nextReceiptNo(tx, a.id, today));
    await db.transaction((tx) => nextReceiptNo(tx, a.id, today));
    expect(await db.transaction((tx) => nextReceiptNo(tx, a.id, tomorrow))).toBe(
      `${a.code}-261010-0001`,
    );
    expect(await db.transaction((tx) => nextReceiptNo(tx, b.id, today))).toBe(
      `${b.code}-261009-0001`,
    );
  });

  it('are unique and gapless when 30 sales race for the same outlet and day', async () => {
    const { id, code } = await createOutlet(db);
    const results = await Promise.all(
      Array.from({ length: 30 }, () => db.transaction((tx) => nextReceiptNo(tx, id, today))),
    );
    expect(new Set(results).size).toBe(30);
    const sequences = results.map((r) => Number(r.split('-').pop())).sort((x, y) => x - y);
    expect(sequences).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(results.every((r) => r.startsWith(`${code}-261009-`))).toBe(true);
  });

  it('give the number back when the sale transaction rolls back (no gap)', async () => {
    const { id, code } = await createOutlet(db);
    await expect(
      db.transaction(async (tx) => {
        await nextReceiptNo(tx, id, today);
        throw new Error('sale failed after taking a number');
      }),
    ).rejects.toThrow('sale failed');
    expect(await db.transaction((tx) => nextReceiptNo(tx, id, today))).toBe(`${code}-261009-0001`);
  });

  it('keeps a stored counter row per outlet and day', async () => {
    const { id } = await createOutlet(db);
    await db.transaction((tx) => nextReceiptNo(tx, id, today));
    await db.transaction((tx) => nextReceiptNo(tx, id, today));
    const rows = await migratorSql`select last_seq from receipt_counters where outlet_id = ${id}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.last_seq).toBe(2);
  });

  it('refuses an unknown outlet', async () => {
    await expect(
      db.transaction((tx) => nextReceiptNo(tx, '00000000-0000-7000-8000-000000000000', today)),
    ).rejects.toThrow(/Unknown outlet/);
  });
});
