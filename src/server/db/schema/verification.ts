import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { ALIAS_KINDS, RECONCILIATION_STATUSES, REPORT_STATUSES } from '@/domain/enums';
import type { ColumnMapping } from '@/domain/guardian/mapping';
import { products } from './catalog';
import { createdAt, day, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';

/** A monthly sales report from Guardian, uploaded by a Manager. */
export const guardianReports = pgTable(
  'guardian_reports',
  {
    id: pk(),
    /** 'YYYY-MM' */
    month: text().notNull(),
    fileName: text().notNull(),
    status: text().notNull().default('UPLOADED'),
    /** The parsed sheet as rows of text cells, kept until the report is finalized. */
    grid: jsonb().$type<string[][]>(),
    mapping: jsonb().$type<ColumnMapping>(),
    rowCount: integer().notNull().default(0),
    uploadedBy: fk()
      .notNull()
      .references(() => users.id),
    finalizedAt: ts(),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('guardian_reports_month_idx').on(t.month, t.createdAt.desc()),
    check('guardian_reports_month_chk', sql`${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('guardian_reports_status_chk', inList(t.status, REPORT_STATUSES)),
  ],
);

export const guardianReportRows = pgTable(
  'guardian_report_rows',
  {
    id: pk(),
    reportId: fk()
      .notNull()
      .references(() => guardianReports.id),
    rowNo: integer().notNull(),
    rawOutlet: text().notNull(),
    rawProduct: text().notNull(),
    qty: integer().notNull(),
    rowDate: day(),
    outletId: fk().references(() => outlets.id),
    productId: fk().references(() => products.id),
  },
  (t) => [
    index('guardian_report_rows_report_idx').on(t.reportId),
    check('guardian_report_rows_qty_chk', sql`${t.qty} >= 0`),
  ],
);

/** Names confirmed once, so next month matches by itself. Normalized text, see domain/guardian/names. */
export const nameAliases = pgTable(
  'name_aliases',
  {
    id: pk(),
    kind: text().notNull(),
    aliasNorm: text().notNull(),
    outletId: fk().references(() => outlets.id),
    productId: fk().references(() => products.id),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('name_aliases_key').on(t.kind, t.aliasNorm),
    check('name_aliases_kind_chk', inList(t.kind, ALIAS_KINDS)),
    check(
      'name_aliases_target_chk',
      sql`(${t.kind} = 'OUTLET' and ${t.outletId} is not null and ${t.productId} is null)
        or (${t.kind} = 'PRODUCT' and ${t.productId} is not null and ${t.outletId} is null)`,
    ),
  ],
);

/** Saved column mappings, so the next month's file needs no mapping work. */
export const importTemplates = pgTable(
  'import_templates',
  {
    id: pk(),
    name: text().notNull(),
    mapping: jsonb().$type<ColumnMapping>().notNull(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('import_templates_name_key').on(sql`lower(${t.name})`)],
);

/** Claim versus Guardian quantity per outlet x product x DA for the report's month. */
export const reconciliationResults = pgTable(
  'reconciliation_results',
  {
    id: pk(),
    reportId: fk()
      .notNull()
      .references(() => guardianReports.id),
    month: text().notNull(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    baId: fk().references(() => users.id),
    claimed: integer().notNull(),
    /** Guardian's quantity for the outlet and product (the whole outlet, not only this DA). */
    guardianQty: integer().notNull(),
    verified: integer().notNull(),
    /** claimed minus verified, never negative. */
    diff: integer().notNull(),
    status: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('reconciliation_results_key').on(
      t.reportId,
      t.outletId,
      t.productId,
      sql`coalesce(${t.baId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    index('reconciliation_results_month_idx').on(t.month),
    index('reconciliation_results_ba_idx').on(t.baId, t.month),
    check('reconciliation_results_status_chk', inList(t.status, RECONCILIATION_STATUSES)),
    check('reconciliation_results_diff_chk', sql`${t.diff} >= 0 and ${t.verified} >= 0`),
  ],
);
