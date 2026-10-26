import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { date, timestamp, uuid } from 'drizzle-orm/pg-core';

/** UUIDv7 primary key, generated in the application (see src/server/db/ids.ts). */
export const pk = () => uuid().primaryKey();

/** Foreign key column type. Add .notNull() and .references() at the call site. */
export const fk = () => uuid();

/** timestamptz as a JS Date. */
export const ts = () => timestamp({ withTimezone: true, mode: 'date' });

export const createdAt = () => ts().notNull().defaultNow();

/** A calendar date as 'YYYY-MM-DD' text. Business dates (Asia/Jakarta) are stored this way. */
export const day = () => date({ mode: 'string' });

/** `column in ('a', 'b')` built from a constant list. Values come from code constants only. */
export function inList(column: AnyColumn, values: readonly string[]): SQL {
  const literals = values.map((value) => sql.raw(`'${value.replaceAll("'", "''")}'`));
  return sql`${column} in (${sql.join(literals, sql`, `)})`;
}
