import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { bigint, timestamp, uuid } from 'drizzle-orm/pg-core';

/** UUIDv7 primary key, generated in the application (see src/server/db/ids.ts). */
export const pk = () => uuid().primaryKey();

/** Foreign key column type. Add .notNull() and .references() at the call site. */
export const fk = () => uuid();

/** timestamptz as a JS Date. */
export const ts = () => timestamp({ withTimezone: true, mode: 'date' });

export const createdAt = () => ts().notNull().defaultNow();

/** Integer rupiah. JS numbers are safe here: totals stay far below 2^53 (ASSUMPTIONS A15). */
export const money = () => bigint({ mode: 'number' });

/** `column in ('a', 'b')` built from a constant list. Values come from code constants only. */
export function inList(column: AnyColumn, values: readonly string[]): SQL {
  const literals = values.map((value) => sql.raw(`'${value.replaceAll("'", "''")}'`));
  return sql`${column} in (${sql.join(literals, sql`, `)})`;
}
