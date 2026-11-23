import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, fk, pk, ts } from './columns';
import { users } from './identity';

/*
 * Push notifications (D147). A person turns them on from the account page; the browser then
 * gives this app an address (the endpoint) at the browser maker's push service, plus two keys.
 * Nothing here is a device identifier in the sense of the product rules: it is what the person
 * chose to hand over, it is deleted when they turn the notifications off, and the browser can
 * revoke it at any time (the push service then answers 404 or 410 and the row is removed).
 */

/** One browser or installed app of one person that agreed to receive notifications. */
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
    createdAt: createdAt(),
    lastSentAt: ts(),
    /** Consecutive failures that were not a clear "gone"; the row is dropped after a few. */
    failures: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_key').on(t.endpoint),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);

/** The kinds of notification a person switched off. Everything else is on. */
export const notificationPrefs = pgTable('notification_prefs', {
  userId: fk()
    .primaryKey()
    .references(() => users.id),
  disabledKinds: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  updatedAt: ts().notNull().defaultNow(),
});

/**
 * One row per notification that was decided on, so the same thing is never sent twice (a
 * reminder once per DA per day, a finding once). `userId` is empty for an event that goes to
 * several people at once.
 */
export const notificationLog = pgTable(
  'notification_log',
  {
    id: pk(),
    dedupeKey: text().notNull(),
    kind: text().notNull(),
    userId: fk().references(() => users.id),
    /** How many devices accepted it. */
    delivered: integer().notNull().default(0),
    sentAt: createdAt(),
  },
  (t) => [
    uniqueIndex('notification_log_dedupe_key').on(t.dedupeKey),
    index('notification_log_sent_idx').on(t.sentAt.desc()),
  ],
);
