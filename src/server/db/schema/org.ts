import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, fk, pk } from './columns';
import { users } from './identity';

export const regions = pgTable(
  'regions',
  {
    id: pk(),
    name: text().notNull(),
    isActive: boolean().notNull().default(true),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('regions_name_key').on(sql`lower(${t.name})`)],
);

export const outlets = pgTable(
  'outlets',
  {
    id: pk(),
    regionId: fk()
      .notNull()
      .references(() => regions.id),
    /** OUR name (Regenesis). Shown on every screen, form and export a Regenesis user reads. */
    name: text().notNull(),
    /** The name Guardian uses. The key for the Guardian report import and reconciliation. */
    guardianName: text().notNull(),
    city: text().notNull(),
    /** Opening time as 'HH:MM' (Asia/Jakarta). Null means unknown: the default hours apply. */
    opensAt: text(),
    closesAt: text(),
    isActive: boolean().notNull().default(true),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('outlets_name_key').on(sql`lower(${t.name})`),
    uniqueIndex('outlets_guardian_name_key').on(sql`lower(${t.guardianName})`),
    index('outlets_region_idx').on(t.regionId),
    check(
      'outlets_hours_chk',
      sql`(${t.opensAt} is null or ${t.opensAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        and (${t.closesAt} is null or ${t.closesAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`,
    ),
  ],
);

/**
 * The main region of a DA, used to group the DA in reports and filters (one row per DA). Since
 * Revision 9 it is no longer where the DA may work: that is `ba_outlets` (D167).
 */
export const baRegions = pgTable(
  'ba_regions',
  {
    baId: fk()
      .primaryKey()
      .references(() => users.id),
    regionId: fk()
      .notNull()
      .references(() => regions.id),
    createdAt: createdAt(),
  },
  (t) => [index('ba_regions_region_idx').on(t.regionId)],
);

/**
 * The stores a DA may work at (Revision 9, D167): any number of stores in any regions, assigned by
 * the Manager, the Superadmin or the SPV. Opening a work day is allowed only at one of them. A DA
 * with no row here falls back to the stores of the main region (installations before Revision 9).
 * An assignment is not history (the work days keep their store), so a row can be removed.
 */
export const baOutlets = pgTable(
  'ba_outlets',
  {
    baId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    createdBy: fk().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('ba_outlets_pair_key').on(t.baId, t.outletId),
    index('ba_outlets_outlet_idx').on(t.outletId),
  ],
);
