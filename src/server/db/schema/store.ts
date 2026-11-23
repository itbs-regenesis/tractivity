import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  type Condition,
  type OutletAttribute,
  STORE_VARIABLE_KINDS,
  STORE_VARIABLE_SOURCES,
} from '@/domain/classification';
import type { ScorecardAnswers, ScorecardField, ScorecardFieldOptions } from '@/domain/scorecard';
import { SCORECARD_KINDS } from '@/domain/scorecard';
import { MOVEMENT_KINDS } from '@/domain/stock-movement';
import { products } from './catalog';
import { createdAt, day, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';

/** A picture as bytes in the database, so one backup holds everything (D126). */
const bytea = customType<{ data: Buffer; default: false }>({
  dataType() {
    return 'bytea';
  },
});

/*
 * Store scorecard (D126) and store classification (D127).
 *
 * The scorecard questions and the classification classes, variables and rules are settings of the
 * Manager: they can change, and every change is audited. The scorecards themselves (a visit and its
 * answers) and the values of the variables are append only, like the other field data.
 */

/** One question of the scorecard form. A removed question is switched off, never deleted. */
export const scorecardFields = pgTable(
  'scorecard_fields',
  {
    id: pk(),
    key: text().notNull(),
    label: text().notNull(),
    section: text().notNull().default('Penilaian toko'),
    kind: text().notNull(),
    required: boolean().notNull().default(false),
    help: text(),
    options: jsonb().$type<ScorecardFieldOptions>().notNull().default(sql`'{}'::jsonb`),
    sortOrder: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('scorecard_fields_key_key').on(t.key),
    check('scorecard_fields_kind_chk', inList(t.kind, SCORECARD_KINDS)),
    check('scorecard_fields_key_chk', sql`${t.key} ~ '^[a-z0-9_]{2,40}$'`),
    check('scorecard_fields_label_chk', sql`char_length(${t.label}) between 3 and 300`),
  ],
);

/** One visit of a supervisor to a store with the form filled in. */
export const scorecards = pgTable(
  'scorecards',
  {
    id: pk(),
    clientUuid: uuid().notNull(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    businessDate: day().notNull(),
    visitedBy: fk()
      .notNull()
      .references(() => users.id),
    answers: jsonb().$type<ScorecardAnswers>().notNull(),
    /** The questions as they were when this was filled in, so an old record always reads right. */
    fieldsSnapshot: jsonb().$type<ScorecardField[]>().notNull(),
    yesCount: integer().notNull().default(0),
    yesTotal: integer().notNull().default(0),
    photoCount: integer().notNull().default(0),
    capturedAt: ts().notNull(),
    recordedAt: ts().notNull().defaultNow(),
    late: boolean().notNull().default(false),
    isDummy: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex('scorecards_client_uuid_key').on(t.clientUuid),
    index('scorecards_outlet_idx').on(t.outletId, t.recordedAt.desc()),
    index('scorecards_date_idx').on(t.businessDate),
    check('scorecards_score_chk', sql`${t.yesCount} between 0 and ${t.yesTotal}`),
  ],
);

/** The pictures of a scorecard, as bytes. Append only. */
export const scorecardPhotos = pgTable(
  'scorecard_photos',
  {
    id: pk(),
    scorecardId: fk()
      .notNull()
      .references(() => scorecards.id),
    fieldKey: text().notNull(),
    fileName: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: integer().notNull(),
    data: bytea().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('scorecard_photos_card_idx').on(t.scorecardId),
    check('scorecard_photos_size_chk', sql`${t.sizeBytes} between 1 and 10485760`),
    check(
      'scorecard_photos_mime_chk',
      inList(t.mimeType, ['image/jpeg', 'image/png', 'image/webp']),
    ),
  ],
);

/** A measure of a store the Manager can use in a classification rule. */
export const storeVariables = pgTable(
  'store_variables',
  {
    id: pk(),
    key: text().notNull(),
    label: text().notNull(),
    kind: text().notNull(),
    unit: text(),
    choices: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    source: text().notNull().default('MANUAL'),
    sourceConfig: jsonb()
      .$type<{
        days?: number | undefined;
        fieldKey?: string | undefined;
        attribute?: OutletAttribute | undefined;
      }>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    sortOrder: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('store_variables_key_key').on(t.key),
    check('store_variables_kind_chk', inList(t.kind, STORE_VARIABLE_KINDS)),
    check('store_variables_source_chk', inList(t.source, STORE_VARIABLE_SOURCES)),
    check('store_variables_key_chk', sql`${t.key} ~ '^[a-z0-9_]{2,40}$'`),
  ],
);

/** The value of a MANUAL variable at a store. Every change is a new row; the newest row wins. */
export const storeVariableValues = pgTable(
  'store_variable_values',
  {
    id: pk(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    variableId: fk()
      .notNull()
      .references(() => storeVariables.id),
    value: jsonb().$type<string | number | boolean | null>(),
    setBy: fk()
      .notNull()
      .references(() => users.id),
    setAt: ts().notNull().defaultNow(),
  },
  (t) => [index('store_variable_values_idx').on(t.outletId, t.variableId, t.setAt.desc())],
);

export const storeClasses = pgTable(
  'store_classes',
  {
    id: pk(),
    code: text().notNull(),
    label: text().notNull(),
    rank: integer().notNull(),
    isDefault: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('store_classes_code_key').on(sql`upper(${t.code})`),
    uniqueIndex('store_classes_default_key')
      .on(t.isDefault)
      .where(sql`${t.isDefault} and ${t.isActive}`),
    check('store_classes_code_chk', sql`${t.code} ~ '^[A-Za-z0-9]{1,4}$'`),
  ],
);

/**
 * A class a person set for a store by their own judgement, with no metric (R6). The newest row that
 * is not cleared is the manual class and it overrides the computed class everywhere the class is used.
 * A row is never deleted: clearing it sets `cleared_at`.
 */
export const storeClassOverrides = pgTable(
  'store_class_overrides',
  {
    id: pk(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    classId: fk()
      .notNull()
      .references(() => storeClasses.id),
    note: text(),
    setBy: fk()
      .notNull()
      .references(() => users.id),
    setAt: ts().notNull().defaultNow(),
    clearedAt: ts(),
    clearedBy: fk().references(() => users.id),
  },
  (t) => [
    // at most one open manual class per store
    uniqueIndex('store_class_overrides_open_key').on(t.outletId).where(sql`${t.clearedAt} is null`),
    index('store_class_overrides_outlet_idx').on(t.outletId),
  ],
);

export const storeClassRules = pgTable(
  'store_class_rules',
  {
    id: pk(),
    classId: fk()
      .notNull()
      .references(() => storeClasses.id),
    name: text().notNull(),
    match: text().notNull().default('ALL'),
    conditions: jsonb().$type<Condition[]>().notNull(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    index('store_class_rules_class_idx').on(t.classId),
    check('store_class_rules_match_chk', inList(t.match, ['ALL', 'ANY'])),
  ],
);

/**
 * Goods that came into a store (DELIVERY) or units moved between two stores (TRANSFER), one row per
 * product (D139). Append only. The live stock estimate adds and takes them after the last count.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: pk(),
    clientUuid: uuid().notNull(),
    kind: text().notNull(),
    fromOutletId: fk().references(() => outlets.id),
    toOutletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qty: integer().notNull(),
    note: text(),
    businessDate: day().notNull(),
    occurredAt: ts().notNull(),
    recordedAt: ts().notNull().defaultNow(),
    recordedBy: fk()
      .notNull()
      .references(() => users.id),
    isDummy: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex('stock_movements_client_product_key').on(t.clientUuid, t.productId),
    index('stock_movements_to_idx').on(t.toOutletId, t.occurredAt.desc()),
    index('stock_movements_from_idx').on(t.fromOutletId, t.occurredAt.desc()),
    check('stock_movements_kind_chk', inList(t.kind, MOVEMENT_KINDS)),
    check('stock_movements_qty_chk', sql`${t.qty} between 1 and 100000`),
    check(
      'stock_movements_route_chk',
      sql`(${t.kind} = 'DELIVERY' and ${t.fromOutletId} is null)
        or (${t.kind} = 'TRANSFER' and ${t.fromOutletId} is not null and ${t.fromOutletId} <> ${t.toOutletId})`,
    ),
    check('stock_movements_note_chk', sql`${t.note} is null or char_length(${t.note}) <= 300`),
  ],
);
