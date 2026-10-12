import { and, desc, eq, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import type { NotificationDto } from '@/lib/api-schemas-requests';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { notifications, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';

export type NewNotification = {
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

/** Writes one in app notification per recipient, inside the caller's transaction. */
export async function notify(
  db: Db | Tx,
  userIds: readonly string[],
  message: NewNotification,
): Promise<void> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await db.insert(notifications).values(
    unique.map((userId) => ({
      id: newId(),
      userId,
      type: message.type,
      title: message.title,
      body: message.body,
      data: message.data ?? {},
    })),
  );
}

/** Every active supervisor: they all see approval requests (there are two of them). */
export async function supervisorIds(db: Db | Tx): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'spv'), eq(users.isActive, true)));
  return rows.map((r) => r.id);
}

function toDto(row: typeof notifications.$inferSelect): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data as Record<string, unknown>,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listNotifications(
  db: Db,
  userId: string,
  options: { limit: number; cursor?: string | undefined; unreadOnly: boolean },
): Promise<{ items: NotificationDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [eq(notifications.userId, userId)];
  if (options.unreadOnly) conditions.push(isNull(notifications.readAt));
  if (options.cursor) {
    const [at, id] = decodeCursor(options.cursor, 2) as [string, string];
    const before = or(
      lt(notifications.createdAt, new Date(at)),
      and(eq(notifications.createdAt, new Date(at)), lt(notifications.id, id)),
    );
    if (before) conditions.push(before);
  }
  const rows = await db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const page = hasMore ? rows.slice(0, options.limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map(toDto),
    nextCursor: hasMore && last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
  };
}

export async function unreadCount(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return Number(row?.count ?? 0);
}

/** Marks some (or all) of the user's own notifications as read. Others' ids are ignored. */
export async function markRead(
  db: Db,
  userId: string,
  input: { ids?: string[] | undefined; all?: boolean | undefined },
  now: Date,
): Promise<number> {
  const conditions: SQL[] = [eq(notifications.userId, userId), isNull(notifications.readAt)];
  if (!input.all) {
    if (!input.ids || input.ids.length === 0) return 0;
    conditions.push(inArray(notifications.id, input.ids));
  }
  const updated = await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(...conditions))
    .returning({ id: notifications.id });
  return updated.length;
}
