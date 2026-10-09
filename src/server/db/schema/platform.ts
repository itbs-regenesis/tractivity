import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { createdAt, fk, pk, ts } from './columns';
import { users } from './identity';

export const notifications = pgTable(
  'notifications',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    type: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb().notNull().default(sql`'{}'::jsonb`),
    readAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user_created_idx').on(t.userId, t.createdAt.desc()),
    index('notifications_unread_idx')
      .on(t.userId, t.createdAt.desc())
      .where(sql`${t.readAt} is null`),
    check('notifications_data_chk', sql`jsonb_typeof(${t.data}) = 'object'`),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    endpoint: text().notNull(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    userAgent: text(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('push_subscriptions_endpoint_key').on(t.endpoint),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);

/**
 * Who did what, when. APPEND ONLY like the stock ledger. `at` is the creation time, so this
 * table has no separate created_at. entity_id is text because it also identifies non UUID
 * entities such as a settings key.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: pk(),
    at: ts().notNull().defaultNow(),
    /** NULL for events with no signed in user, e.g. a failed login. */
    actorUserId: fk().references(() => users.id),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text(),
    before: jsonb(),
    after: jsonb(),
    ip: text(),
    requestId: text(),
  },
  (t) => [
    index('audit_log_at_idx').on(t.at.desc()),
    index('audit_log_entity_idx').on(t.entityType, t.entityId, t.at.desc()),
    index('audit_log_actor_idx').on(t.actorUserId, t.at.desc()),
  ],
);

/** Operator settings (void window, thresholds, business name). Defaults are set by migration 0004. */
export const appSettings = pgTable('app_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: fk().references(() => users.id),
  updatedAt: ts().notNull().defaultNow(),
  createdAt: createdAt(),
});
