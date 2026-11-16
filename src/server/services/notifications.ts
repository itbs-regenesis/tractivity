import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { addDays, businessDateOf } from '@/domain/dates';
import type { UserRole, WorkShiftKey } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import {
  closeDue,
  expectedToWork,
  isNotificationKind,
  kindsForRole,
  LOW_SCORECARD_PERCENT,
  lateDue,
  type NotificationKind,
  reminderDue,
} from '@/domain/notifications';
import { WORK_SHIFTS } from '@/domain/work-shift';
import type {
  NotificationConfigDto,
  PreferencesBody,
  SubscribeBody,
} from '@/lib/api-schemas-notify';
import { fill } from '@/lib/i18n/fill';
import { idNotify as n } from '@/lib/i18n/id-notify';
import { type RequestContext, writeAudit } from '../audit/audit';
import { getConfig } from '../config';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import {
  anomalyFlags,
  nonWorkingDays,
  notificationLog,
  notificationPrefs,
  outlets,
  pushSubscriptions,
  scorecards,
  shifts,
  users,
} from '../db/schema';
import { getLogger } from '../logger';
import type { Actor } from './users';

/*
 * Push notifications (D147). The pieces are small on purpose:
 *  - a Sender turns "this subscription, this text" into one Web Push request (or a test double);
 *  - deliver() applies each person's own switches, sends to all their devices and cleans up the
 *    devices the browser has given up;
 *  - runNotificationJob() decides what is due right now and claims it in notification_log first,
 *    so a restart or a second tick can never send the same thing twice.
 * Nothing here changes work data. Every notification is a pointer to a screen that already exists.
 */

export type PushPayload = { title: string; body: string; url: string; tag: string };
export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
/** Throws an error with a `statusCode` when the push service refuses (404 and 410 mean gone). */
export type Sender = (target: PushTarget, payload: PushPayload) => Promise<void>;

/** Subscriptions that fail this many times in a row (not "gone") are dropped. */
const MAX_FAILURES = 5;
/** Anomalies and scorecards older than this are never announced (a fresh install, a restart). */
const FRESH_HOURS = 24;

export function pushConfigured(): boolean {
  const config = getConfig();
  return Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);
}

/** The real sender, or null when the keys are not set. Loaded lazily to keep it out of other code. */
export async function createWebPushSender(): Promise<Sender | null> {
  const config = getConfig();
  if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) return null;
  const webpush = await import('web-push');
  // the push services want an https address or a mailto; a plain http address (local
  // development) gets a placeholder, which is only a claim and is never used to write to anyone
  const subject =
    config.VAPID_SUBJECT ??
    (config.APP_URL.startsWith('https://') ? config.APP_URL : 'mailto:noreply@tractivity.invalid');
  webpush.setVapidDetails(subject, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);
  return async (target, payload) => {
    await webpush.sendNotification(target, JSON.stringify(payload), {
      TTL: 60 * 60,
      urgency: 'high',
    });
  };
}

const statusOf = (error: unknown): number | null =>
  typeof error === 'object' && error !== null && 'statusCode' in error
    ? Number((error as { statusCode: unknown }).statusCode)
    : null;

// ---- one person's settings ------------------------------------------------------------------

async function disabledKindsOf(db: Db, userId: string): Promise<string[]> {
  const [row] = await db
    .select({ disabledKinds: notificationPrefs.disabledKinds })
    .from(notificationPrefs)
    .where(eq(notificationPrefs.userId, userId));
  return row?.disabledKinds ?? [];
}

export async function getNotificationConfig(
  db: Db,
  user: { id: string; role: UserRole },
): Promise<NotificationConfigDto> {
  const [disabled, [devices]] = await Promise.all([
    disabledKindsOf(db, user.id),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, user.id)),
  ]);
  return {
    configured: pushConfigured(),
    publicKey: getConfig().VAPID_PUBLIC_KEY ?? null,
    kinds: kindsForRole(user.role).map((kind) => ({ kind, enabled: !disabled.includes(kind) })),
    devices: devices?.n ?? 0,
  };
}

/** Saves or moves a subscription to this person (a shared tablet changes hands). */
export async function subscribe(
  db: Db,
  context: RequestContext,
  user: Actor,
  body: SubscribeBody,
  now: Date,
): Promise<NotificationConfigDto> {
  if (!pushConfigured()) throw new AppError('NOTIFICATIONS_OFF');
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: pushSubscriptions.id, userId: pushSubscriptions.userId })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, body.endpoint));
    if (existing) {
      await tx
        .update(pushSubscriptions)
        .set({ userId: user.id, p256dh: body.keys.p256dh, auth: body.keys.auth, failures: 0 })
        .where(eq(pushSubscriptions.id, existing.id));
    } else {
      await tx.insert(pushSubscriptions).values({
        id: newId(),
        userId: user.id,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        createdAt: now,
      });
    }
    // the address itself is a capability and stays out of the audit record
    if (!existing || existing.userId !== user.id) {
      await writeAudit(tx, context, {
        action: 'notification.subscribe',
        entityType: 'push_subscription',
        entityId: existing?.id ?? null,
        after: { moved: Boolean(existing) },
      });
    }
  });
  return getNotificationConfig(db, user);
}

export async function unsubscribe(
  db: Db,
  context: RequestContext,
  user: Actor,
  endpoint: string,
): Promise<NotificationConfigDto> {
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, user.id)))
      .returning({ id: pushSubscriptions.id });
    if (removed.length > 0) {
      await writeAudit(tx, context, {
        action: 'notification.unsubscribe',
        entityType: 'push_subscription',
        entityId: removed[0]?.id ?? null,
      });
    }
  });
  return getNotificationConfig(db, user);
}

export async function setPreferences(
  db: Db,
  context: RequestContext,
  user: Actor,
  body: PreferencesBody,
  now: Date,
): Promise<NotificationConfigDto> {
  const allowed = new Set<string>(kindsForRole(user.role));
  const disabledKinds = [...new Set(body.disabledKinds)].filter((kind) => allowed.has(kind));
  await db.transaction(async (tx) => {
    await tx
      .insert(notificationPrefs)
      .values({ userId: user.id, disabledKinds, updatedAt: now })
      .onConflictDoUpdate({
        target: notificationPrefs.userId,
        set: { disabledKinds, updatedAt: now },
      });
    await writeAudit(tx, context, {
      action: 'notification.preferences',
      entityType: 'notification_prefs',
      entityId: user.id,
      after: { disabledKinds },
    });
  });
  return getNotificationConfig(db, user);
}

// ---- sending ----------------------------------------------------------------------------------

/**
 * Sends one payload to every device of the given people who have not switched the kind off.
 * Returns how many devices accepted it.
 */
export async function deliver(
  db: Db,
  send: Sender,
  userIds: readonly string[],
  kind: NotificationKind,
  payload: PushPayload,
  now: Date,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const prefs = await db
    .select({ userId: notificationPrefs.userId, disabledKinds: notificationPrefs.disabledKinds })
    .from(notificationPrefs)
    .where(inArray(notificationPrefs.userId, [...userIds]));
  const off = new Set(prefs.filter((p) => p.disabledKinds.includes(kind)).map((p) => p.userId));
  const wanted = userIds.filter((id) => !off.has(id));
  if (wanted.length === 0) return 0;

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, wanted));
  let delivered = 0;
  for (const sub of subs) {
    try {
      await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
      delivered += 1;
      await db
        .update(pushSubscriptions)
        .set({ lastSentAt: now, failures: 0 })
        .where(eq(pushSubscriptions.id, sub.id));
    } catch (error) {
      const status = statusOf(error);
      if (status === 404 || status === 410 || sub.failures + 1 >= MAX_FAILURES) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
      } else {
        await db
          .update(pushSubscriptions)
          .set({ failures: sub.failures + 1 })
          .where(eq(pushSubscriptions.id, sub.id));
      }
      getLogger().warn({ status }, 'push not delivered');
    }
  }
  return delivered;
}

/** Records that something was decided; false when it already was (so it is not sent again). */
async function claim(
  db: Db,
  dedupeKey: string,
  kind: NotificationKind,
  userId: string | null,
): Promise<boolean> {
  const rows = await db
    .insert(notificationLog)
    .values({ id: newId(), dedupeKey, kind, userId })
    .onConflictDoNothing({ target: notificationLog.dedupeKey })
    .returning({ id: notificationLog.id });
  return rows.length > 0;
}

async function recordDelivered(db: Db, dedupeKeys: string[], delivered: number): Promise<void> {
  if (dedupeKeys.length === 0) return;
  await db
    .update(notificationLog)
    .set({ delivered })
    .where(inArray(notificationLog.dedupeKey, dedupeKeys));
}

/** The test button: goes to the caller's own devices only, whatever their switches say. */
export async function sendTest(db: Db, send: Sender, userId: string, now: Date): Promise<number> {
  return deliver(
    db,
    send,
    [userId],
    'TEST',
    { title: n.messages.test.title, body: n.messages.test.body, url: '/', tag: 'test' },
    now,
  );
}

// ---- what is due right now --------------------------------------------------------------------

export type JobResult = {
  shiftReminders: number;
  closeReminders: number;
  notStarted: number;
  attention: number;
  lowScorecards: number;
};

/**
 * Staff who should hear about something. Data marked as demo data only reaches demo accounts, so
 * a pilot server's real managers are never woken by the test BAs.
 */
async function staffIds(db: Db, subjectIsDummy: boolean): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        inArray(users.role, ['MANAGER', 'SPV', 'SUPERADMIN']),
        eq(users.isActive, true),
        subjectIsDummy ? eq(users.isDummy, true) : undefined,
      ),
    );
  return rows.map((r) => r.id);
}

/**
 * `only.baIds` limits the BA checks to those people (tests and one off runs); the findings and
 * scorecards are always the fresh ones of the last day.
 */
export async function runNotificationJob(
  db: Db,
  now: Date,
  send: Sender,
  only: { baIds?: readonly string[] } = {},
): Promise<JobResult> {
  const result: JobResult = {
    shiftReminders: 0,
    closeReminders: 0,
    notStarted: 0,
    attention: 0,
    lowScorecards: 0,
  };
  const today = businessDateOf(now);

  // --- BAs: reminders to start and to close, and who is late -----------------------------------
  const bas = await db
    .select({ id: users.id, name: users.fullName, isDummy: users.isDummy })
    .from(users)
    .where(
      and(
        eq(users.role, 'BA'),
        eq(users.isActive, true),
        only.baIds ? inArray(users.id, [...only.baIds]) : undefined,
      ),
    );
  if (bas.length > 0) {
    const baIds = bas.map((b) => b.id);
    const [recent, off] = await Promise.all([
      db
        .select({
          baId: shifts.baId,
          date: shifts.businessDate,
          workShift: shifts.workShift,
          status: shifts.status,
        })
        .from(shifts)
        .where(and(inArray(shifts.baId, baIds), gte(shifts.businessDate, addDays(today, -28))))
        .orderBy(desc(shifts.businessDate)),
      db
        .select({ baId: nonWorkingDays.baId })
        .from(nonWorkingDays)
        .where(and(inArray(nonWorkingDays.baId, baIds), eq(nonWorkingDays.businessDate, today))),
    ]);
    const offToday = new Set(off.map((o) => o.baId));
    const late: Array<{ id: string; name: string; isDummy: boolean }> = [];

    for (const ba of bas) {
      const own = recent.filter((s) => s.baId === ba.id);
      const todays = own.find((s) => s.date === today);
      const usual = (own.find((s) => s.workShift)?.workShift ?? 'PAGI') as WorkShiftKey;
      if (!todays) {
        const before = own.map((s) => s.date).filter((date) => date < today);
        if (offToday.has(ba.id) || !expectedToWork(before, today)) continue;
        if (reminderDue(now, usual)) {
          const key = `shift-reminder:${today}:${ba.id}`;
          if (await claim(db, key, 'SHIFT_REMINDER', ba.id)) {
            const shift = WORK_SHIFTS[usual];
            const delivered = await deliver(
              db,
              send,
              [ba.id],
              'SHIFT_REMINDER',
              {
                title: n.messages.shiftReminder.title,
                body: fill(n.messages.shiftReminder.body, {
                  shift: shift.label,
                  start: shift.start,
                }),
                url: '/ba/mulai',
                tag: 'shift-reminder',
              },
              now,
            );
            await recordDelivered(db, [key], delivered);
            result.shiftReminders += 1;
          }
        }
        if (lateDue(now, usual)) late.push(ba);
      } else if (
        todays.status === 'OPEN' &&
        closeDue(now, (todays.workShift ?? usual) as WorkShiftKey)
      ) {
        const key = `close-reminder:${today}:${ba.id}`;
        if (await claim(db, key, 'CLOSE_REMINDER', ba.id)) {
          const shift = WORK_SHIFTS[(todays.workShift ?? usual) as WorkShiftKey];
          const delivered = await deliver(
            db,
            send,
            [ba.id],
            'CLOSE_REMINDER',
            {
              title: n.messages.closeReminder.title,
              body: fill(n.messages.closeReminder.body, { shift: shift.label }),
              url: '/ba',
              tag: 'close-reminder',
            },
            now,
          );
          await recordDelivered(db, [key], delivered);
          result.closeReminders += 1;
        }
      }
    }

    for (const dummy of [false, true]) {
      const fresh: typeof late = [];
      for (const ba of late.filter((b) => b.isDummy === dummy)) {
        if (await claim(db, `ba-late:${today}:${ba.id}`, 'BA_NOT_STARTED', null)) fresh.push(ba);
      }
      if (fresh.length === 0) continue;
      const names = fresh.slice(0, 2).map((b) => b.name);
      const body =
        fresh.length <= 2
          ? fill(n.messages.notStarted.one, { names: names.join(' dan ') })
          : fill(n.messages.notStarted.many, { names: names.join(', '), n: fresh.length - 2 });
      await deliver(
        db,
        send,
        await staffIds(db, dummy),
        'BA_NOT_STARTED',
        { title: n.messages.notStarted.title, body, url: '/dasbor/aktivitas', tag: 'ba-late' },
        now,
      );
      result.notStarted += fresh.length;
    }
  }

  const since = new Date(now.getTime() - FRESH_HOURS * 3600_000);

  // --- new findings ("Perlu dilihat") ----------------------------------------------------------
  const flags = await db
    .select({ id: anomalyFlags.id, isDummy: anomalyFlags.isDummy })
    .from(anomalyFlags)
    .where(and(eq(anomalyFlags.status, 'BARU'), gte(anomalyFlags.createdAt, since)));
  for (const dummy of [false, true]) {
    const fresh: string[] = [];
    for (const flag of flags.filter((f) => f.isDummy === dummy)) {
      if (await claim(db, `anomaly:${flag.id}`, 'ATTENTION', null)) fresh.push(flag.id);
    }
    if (fresh.length === 0) continue;
    await deliver(
      db,
      send,
      await staffIds(db, dummy),
      'ATTENTION',
      {
        title: n.messages.attention.title,
        body:
          fresh.length === 1
            ? n.messages.attention.one
            : fill(n.messages.attention.many, { n: fresh.length }),
        url: '/dasbor/perhatian',
        tag: 'attention',
      },
      now,
    );
    result.attention += fresh.length;
  }

  // --- a scorecard that came out low -----------------------------------------------------------
  const cards = await db
    .select({
      id: scorecards.id,
      store: outlets.name,
      yes: scorecards.yesCount,
      total: scorecards.yesTotal,
      isDummy: scorecards.isDummy,
    })
    .from(scorecards)
    .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
    .where(
      and(
        gte(scorecards.recordedAt, since),
        sql`${scorecards.yesTotal} > 0 and ${scorecards.yesCount} * 100 < ${LOW_SCORECARD_PERCENT} * ${scorecards.yesTotal}`,
      ),
    );
  for (const card of cards) {
    if (!(await claim(db, `scorecard:${card.id}`, 'LOW_SCORECARD', null))) continue;
    await deliver(
      db,
      send,
      await staffIds(db, card.isDummy),
      'LOW_SCORECARD',
      {
        title: n.messages.lowScorecard.title,
        body: fill(n.messages.lowScorecard.body, {
          store: card.store,
          percent: Math.round((card.yes / card.total) * 100),
        }),
        url: '/dasbor/scorecard',
        tag: `scorecard-${card.id}`,
      },
      now,
    );
    result.lowScorecards += 1;
  }

  return result;
}

export { isNotificationKind };
