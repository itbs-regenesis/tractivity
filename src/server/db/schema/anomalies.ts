import { sql } from 'drizzle-orm';
import { boolean, check, index, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { ANOMALY_KINDS, ANOMALY_STATUSES } from '@/domain/enums';
import { createdAt, day, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';

/** Things worth a look. Never a penalty. The dedupe key keeps one flag per finding. */
export const anomalyFlags = pgTable(
  'anomaly_flags',
  {
    id: pk(),
    kind: text().notNull(),
    baId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk().references(() => outlets.id),
    businessDate: day().notNull(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    dedupeKey: text().notNull(),
    status: text().notNull().default('BARU'),
    seenBy: fk().references(() => users.id),
    seenAt: ts(),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('anomaly_flags_dedupe_key').on(t.dedupeKey),
    index('anomaly_flags_status_idx').on(t.status, t.businessDate.desc()),
    index('anomaly_flags_ba_idx').on(t.baId, t.businessDate.desc()),
    check('anomaly_flags_kind_chk', inList(t.kind, ANOMALY_KINDS)),
    check('anomaly_flags_status_chk', inList(t.status, ANOMALY_STATUSES)),
  ],
);
