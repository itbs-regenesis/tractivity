import { index, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { createdAt, fk, pk, ts } from './columns';
import { users } from './identity';

/**
 * Who did what, when. APPEND ONLY: the app role has no UPDATE or DELETE and a trigger refuses
 * both. `at` is the creation time, so this table has no separate created_at. entity_id is text
 * because it also identifies non UUID entities such as a settings key.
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
    /** Why, when the action needs one (corrections, voids, retroactive changes). */
    reason: text(),
    ip: text(),
    requestId: text(),
  },
  (t) => [
    index('audit_log_at_idx').on(t.at.desc()),
    index('audit_log_entity_idx').on(t.entityType, t.entityId, t.at.desc()),
    index('audit_log_actor_idx').on(t.actorUserId, t.at.desc()),
  ],
);

/** Operator settings (thresholds, windows). Defaults live in src/domain/settings.ts. */
export const appSettings = pgTable('app_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: fk().references(() => users.id),
  updatedAt: ts().notNull().defaultNow(),
  createdAt: createdAt(),
});
