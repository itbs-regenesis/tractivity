import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
} from 'drizzle-orm/pg-core';
import {
  ISO_WEEKDAYS,
  PROMOTION_PRODUCT_ROLES,
  PROMOTION_STATUSES,
  PROMOTION_TYPES,
  STACKING_MODES,
} from '@/domain/enums';
import { products } from './catalog';
import { createdAt, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './outlets';

export const promotions = pgTable(
  'promotions',
  {
    id: pk(),
    name: text().notNull(),
    description: text(),
    type: text().notNull(),
    status: text().notNull().default('draft'),
    /** Type specific parameters. Validated in the application by a Zod discriminated union. */
    params: jsonb().notNull(),
    startsAt: ts().notNull(),
    endsAt: ts().notNull(),
    /** ISO weekdays 1 (Monday) to 7 (Sunday). NULL means every day. */
    daysOfWeek: smallint().array(),
    allOutlets: boolean().notNull().default(true),
    /** Lower runs first. */
    priority: integer().notNull().default(100),
    stackingMode: text().notNull().default('EXCLUSIVE'),
    maxTotalUses: integer(),
    usesCount: integer().notNull().default(0),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('promotions_type_chk', inList(t.type, PROMOTION_TYPES)),
    check('promotions_status_chk', inList(t.status, PROMOTION_STATUSES)),
    check('promotions_stacking_chk', inList(t.stackingMode, STACKING_MODES)),
    check('promotions_params_object_chk', sql`jsonb_typeof(${t.params}) = 'object'`),
    check('promotions_period_chk', sql`${t.endsAt} > ${t.startsAt}`),
    check(
      'promotions_days_chk',
      sql`${t.daysOfWeek} is null or (cardinality(${t.daysOfWeek}) > 0 and ${t.daysOfWeek} <@ ARRAY[${sql.raw(ISO_WEEKDAYS.join(','))}]::smallint[])`,
    ),
    check(
      'promotions_uses_chk',
      sql`${t.usesCount} >= 0 and (${t.maxTotalUses} is null or (${t.maxTotalUses} > 0 and ${t.usesCount} <= ${t.maxTotalUses}))`,
    ),
    index('promotions_active_idx').on(t.status, t.startsAt, t.endsAt),
  ],
);

export const promotionOutlets = pgTable(
  'promotion_outlets',
  {
    promotionId: fk()
      .notNull()
      .references(() => promotions.id, { onDelete: 'cascade' }),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'promotion_outlets_pkey', columns: [t.promotionId, t.outletId] }),
    index('promotion_outlets_outlet_idx').on(t.outletId),
  ],
);

export const promotionProducts = pgTable(
  'promotion_products',
  {
    promotionId: fk()
      .notNull()
      .references(() => promotions.id, { onDelete: 'cascade' }),
    productId: fk()
      .notNull()
      .references(() => products.id),
    role: text().notNull(),
    qty: integer(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'promotion_products_pkey', columns: [t.promotionId, t.productId, t.role] }),
    check('promotion_products_role_chk', inList(t.role, PROMOTION_PRODUCT_ROLES)),
    check('promotion_products_qty_chk', sql`${t.qty} is null or ${t.qty} > 0`),
    index('promotion_products_product_idx').on(t.productId),
  ],
);
