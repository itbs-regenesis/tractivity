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

/** A DA belongs to exactly one region: the primary key on ba_id is that rule. */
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
