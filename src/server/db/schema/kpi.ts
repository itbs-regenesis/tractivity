import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { KPI_METRICS, KPI_PERIODS, TARGET_SCOPES } from '@/domain/enums';
import { products } from './catalog';
import { createdAt, day, fk, inList, pk } from './columns';
import { users } from './identity';
import { outlets } from './org';

/**
 * A KPI is a fixed metric over a fixed period. Changing it never rewrites history: the old row
 * is closed (valid_to) and a new row with the same series_id opens. The exclusion constraint
 * that forbids overlapping versions of one series is in migration 0001.
 */
export const kpiDefinitions = pgTable(
  'kpi_definitions',
  {
    id: pk(),
    /** Stable identity of the KPI across its versions. */
    seriesId: uuid().notNull(),
    name: text().notNull(),
    metric: text().notNull(),
    period: text().notNull(),
    /** Filters for unit_terjual_per_sku: exactly one of the two. */
    productId: fk().references(() => products.id),
    productRange: text(),
    validFrom: day().notNull(),
    /** Exclusive: the version no longer applies from this date on. Null while open ended. */
    validTo: day(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('kpi_definitions_series_idx').on(t.seriesId, t.validFrom),
    uniqueIndex('kpi_definitions_open_key').on(t.seriesId).where(sql`${t.validTo} is null`),
    check('kpi_definitions_metric_chk', inList(t.metric, KPI_METRICS)),
    check('kpi_definitions_period_chk', inList(t.period, KPI_PERIODS)),
    check('kpi_definitions_valid_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
    check(
      'kpi_definitions_filter_chk',
      sql`case when ${t.metric} = 'unit_terjual_per_sku'
        then (${t.productId} is not null) <> (${t.productRange} is not null)
        else ${t.productId} is null and ${t.productRange} is null end`,
    ),
  ],
);

/** A target value for a KPI series and a scope. Versioned like the KPI itself. */
export const targets = pgTable(
  'targets',
  {
    id: pk(),
    seriesId: uuid().notNull(),
    scope: text().notNull(),
    baId: fk().references(() => users.id),
    outletId: fk().references(() => outlets.id),
    value: numeric({ precision: 12, scale: 2, mode: 'number' }).notNull(),
    weight: integer().notNull().default(1),
    /** Cap, in percent, on the attainment used by the combined score. Display stays uncapped. */
    capPct: integer().notNull().default(100),
    /** Scale the target down by the BA's non working days in the period. */
    proportional: boolean().notNull().default(false),
    /** The date range of a RANGE period KPI. Null for daily, weekly and monthly KPIs. */
    rangeStart: day(),
    rangeEnd: day(),
    validFrom: day().notNull(),
    validTo: day(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('targets_series_idx').on(t.seriesId, t.validFrom),
    index('targets_ba_idx').on(t.baId),
    index('targets_outlet_idx').on(t.outletId),
    check('targets_scope_chk', inList(t.scope, TARGET_SCOPES)),
    check('targets_value_chk', sql`${t.value} > 0`),
    check('targets_weight_chk', sql`${t.weight} between 1 and 1000`),
    check('targets_cap_chk', sql`${t.capPct} between 1 and 1000`),
    check('targets_valid_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
    check(
      'targets_range_chk',
      sql`(${t.rangeStart} is null) = (${t.rangeEnd} is null)
        and (${t.rangeStart} is null or ${t.rangeEnd} >= ${t.rangeStart})`,
    ),
    check(
      'targets_scope_subject_chk',
      sql`case ${t.scope}
        when 'ALL' then ${t.baId} is null and ${t.outletId} is null
        when 'BA' then ${t.baId} is not null and ${t.outletId} is null
        when 'OUTLET' then ${t.baId} is null and ${t.outletId} is not null
        when 'BA_OUTLET' then ${t.baId} is not null and ${t.outletId} is not null
        else false end`,
    ),
  ],
);
