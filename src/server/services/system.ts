import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { checkPassword } from '@/domain/password';
import type { LoginActivityDto, SessionRowDto, SystemInfoDto } from '@/lib/api-schemas-store';
import { type RequestContext, writeAudit } from '../audit/audit';
import { LOCKOUT_WINDOW_MS, USER_FAILURE_LIMIT } from '../auth/login';
import { revokeAllPasskeys } from '../auth/passkeys';
import { hashPassword } from '../auth/passwords';
import { revokeAllSessions } from '../auth/sessions';
import { getConfig } from '../config';
import type { Db } from '../db/client';
import { readExpectedMigrations } from '../db/migration-status';
import {
  loginAttempts,
  notificationLog,
  outlets,
  pushSubscriptions,
  sessions,
  shifts,
  users,
} from '../db/schema';
import { notifyJobState } from '../notify-job';
import { pushStatus } from './notifications';

/*
 * What only the Superadmin may do (D125): look at the system and the database, see every session,
 * set a password, lift a sign in lock and read who tried to sign in. Everything that changes
 * something is audited; nothing here ever returns a password hash, a token or a secret.
 */

const BACKUP_DIR = process.env.BACKUP_DIR ?? '/backups';

async function backupFiles(): Promise<SystemInfoDto['backups']> {
  try {
    const names = await readdir(BACKUP_DIR);
    const files: SystemInfoDto['backups']['files'] = [];
    for (const name of names) {
      if (!/\.(dump|sql|gz|tar)$/i.test(name)) continue;
      const info = await stat(path.join(BACKUP_DIR, name));
      if (info.isFile()) {
        files.push({ name, sizeBytes: info.size, modifiedAt: info.mtime.toISOString() });
      }
    }
    files.sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1));
    return { folderVisible: true, files: files.slice(0, 10) };
  } catch {
    return { folderVisible: false, files: [] };
  }
}

/** Web Push as the Superadmin needs to see it: the keys, the job, the devices and what went out. */
async function pushFacts(db: Db, now: Date): Promise<SystemInfoDto['push']> {
  const [devices] = await db
    .select({
      devices: count(),
      people: sql<number>`count(distinct ${pushSubscriptions.userId})::int`,
      failing: sql<number>`count(*) filter (where ${pushSubscriptions.failures} > 0)::int`,
    })
    .from(pushSubscriptions);
  const [sent] = await db
    .select({ n: sql<number>`coalesce(sum(${notificationLog.delivered}), 0)::int` })
    .from(notificationLog)
    .where(gt(notificationLog.sentAt, new Date(now.getTime() - 24 * 3_600_000)));
  const job = notifyJobState();
  return {
    status: pushStatus(),
    job: {
      startedAt: job.startedAt,
      lastRunAt: job.lastRunAt,
      lastSent: job.lastSent,
      lastError: job.lastError,
    },
    devices: devices?.devices ?? 0,
    people: devices?.people ?? 0,
    failing: devices?.failing ?? 0,
    sentLast24h: sent?.n ?? 0,
  };
}

export async function getSystemInfo(db: Db, now: Date): Promise<SystemInfoDto> {
  const started = performance.now();
  await db.execute(sql`select 1`);
  const latencyMs = Math.round((performance.now() - started) * 10) / 10;

  const [meta] = await db.execute<{
    version: string;
    size: string;
    connections: number;
  }>(sql`select
      split_part(version(), ' ', 2) as version,
      pg_database_size(current_database())::text as size,
      (select count(*)::int from pg_stat_activity where datname = current_database()) as connections`);
  const tables = await db.execute<{ name: string; rows: string; size: string }>(sql`
    select relname as name, n_live_tup::text as rows, pg_total_relation_size(relid)::text as size
    from pg_stat_user_tables
    order by pg_total_relation_size(relid) desc
    limit 40`);
  let migrationsApplied = 0;
  try {
    const [applied] = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
    );
    migrationsApplied = applied?.n ?? 0;
  } catch {
    migrationsApplied = (await readExpectedMigrations()).count;
  }

  const [dummyUsers] = await db.select({ n: count() }).from(users).where(eq(users.isDummy, true));
  const [dummyOutlets] = await db
    .select({ n: count() })
    .from(outlets)
    .where(eq(outlets.isDummy, true));
  const [dummyShifts] = await db
    .select({ n: count() })
    .from(shifts)
    .where(eq(shifts.isDummy, true));
  const config = getConfig();

  return {
    generatedAt: now.toISOString(),
    app: {
      version: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev',
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
    },
    database: {
      version: meta?.version ?? '?',
      sizeBytes: Number(meta?.size ?? 0),
      connections: meta?.connections ?? 0,
      migrationsApplied,
      latencyMs,
    },
    tables: tables.map((t) => ({ name: t.name, rows: Number(t.rows), sizeBytes: Number(t.size) })),
    demoData: {
      users: dummyUsers?.n ?? 0,
      outlets: dummyOutlets?.n ?? 0,
      shifts: dummyShifts?.n ?? 0,
    },
    backups: await backupFiles(),
    settings: {
      appUrl: config.APP_URL,
      trustedProxy: config.TRUSTED_PROXY,
      anomalyJob: config.ANOMALY_JOB,
      logLevel: config.LOG_LEVEL,
    },
    push: await pushFacts(db, now),
  };
}

// ---------------------------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------------------------

/** Every session that is signed in right now, newest activity first. */
export async function listAllSessions(
  db: Db,
  now: Date,
  currentSessionId: string,
): Promise<{ items: SessionRowDto[] }> {
  const rows = await db
    .select({
      id: sessions.id,
      userId: sessions.userId,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      lastSeenAt: sessions.lastSeenAt,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
    .orderBy(desc(sessions.lastSeenAt))
    .limit(200);
  // the session in use first, then the most recently active
  rows.sort((a, b) => Number(b.id === currentSessionId) - Number(a.id === currentSessionId));
  return {
    items: rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      username: r.username,
      fullName: r.fullName,
      role: r.role as UserRole,
      userAgent: r.userAgent,
      ip: r.ip,
      lastSeenAt: r.lastSeenAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      isCurrent: r.id === currentSessionId,
    })),
  };
}

/** Signs one session out. The Superadmin cannot cut the session they are using by mistake. */
export async function revokeAnySession(
  db: Db,
  context: RequestContext,
  currentSessionId: string,
  sessionId: string,
  now: Date,
): Promise<void> {
  if (sessionId === currentSessionId) throw new AppError('CONFLICT', { field: 'session' });
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id, userId: sessions.userId });
    if (!row) throw new AppError('NOT_FOUND');
    await writeAudit(tx, context, {
      action: 'session.revoked_by_admin',
      entityType: 'user',
      entityId: row.userId,
      after: { sessionId },
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Passwords and locks
// ---------------------------------------------------------------------------------------------

/**
 * Sets a chosen password for any account. The person must change it at the next sign in, every
 * session and trusted device of the account is ended, and the password is never written to the
 * audit log or returned.
 */
export async function setUserPassword(
  db: Db,
  context: RequestContext,
  targetId: string,
  password: string,
  now: Date,
): Promise<void> {
  const [target] = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.id, targetId));
  if (!target) throw new AppError('NOT_FOUND');
  const problem = checkPassword(password, target.username);
  if (problem) throw new AppError('WEAK_PASSWORD', { reason: problem });
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true, updatedAt: now })
      .where(eq(users.id, targetId));
    await revokeAllSessions(tx, targetId, now);
    await revokeAllPasskeys(tx, context, targetId, 'password_set', now);
    await writeAudit(tx, context, {
      action: 'user.password_set',
      entityType: 'user',
      entityId: targetId,
    });
  });
}

/** Usernames that are locked out now: the failure limit reached since their last success. */
export async function listLockouts(db: Db, now: Date) {
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MS);
  const rows = await db.execute<{ username: string; failures: number; last_at: Date }>(sql`
    select a.username, count(*)::int as failures, max(a.created_at) as last_at
    from ${loginAttempts} a
    where a.succeeded = false
      and a.created_at > ${windowStart.toISOString()}::timestamptz
      and a.created_at > coalesce((
        select max(s.created_at) from ${loginAttempts} s
        where s.username = a.username and s.succeeded = true
      ), '-infinity'::timestamptz)
    group by a.username
    having count(*) >= ${USER_FAILURE_LIMIT}
    order by max(a.created_at) desc
    limit 100`);
  return {
    items: rows.map((r) => ({
      username: r.username,
      failures: r.failures,
      lastAt: new Date(r.last_at).toISOString(),
    })),
  };
}

/** Lifts the sign in lock of one username by forgetting its recent failures. Audited. */
export async function clearLockout(
  db: Db,
  context: RequestContext,
  username: string,
  now: Date,
): Promise<number> {
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MS);
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(loginAttempts)
      .where(
        and(
          eq(loginAttempts.username, username.toLowerCase()),
          eq(loginAttempts.succeeded, false),
          gt(loginAttempts.createdAt, windowStart),
        ),
      )
      .returning({ id: loginAttempts.id });
    await writeAudit(tx, context, {
      action: 'auth.lock_cleared',
      entityType: 'login',
      entityId: username.toLowerCase(),
      after: { failuresForgotten: removed.length },
    });
    return removed.length;
  });
}

export async function listLoginActivity(
  db: Db,
  options: { failedOnly: boolean; limit: number },
): Promise<LoginActivityDto> {
  const rows = await db
    .select()
    .from(loginAttempts)
    .where(options.failedOnly ? eq(loginAttempts.succeeded, false) : undefined)
    .orderBy(desc(loginAttempts.createdAt))
    .limit(options.limit);
  return {
    items: rows.map((r) => ({
      username: r.username,
      ip: r.ip,
      succeeded: r.succeeded,
      at: r.createdAt.toISOString(),
    })),
  };
}

/**
 * A backup file for the Superadmin to download (D141). The name must be one the backup listing
 * shows (letters, digits, dot, dash and underscore, a backup extension), so no path can be built
 * out of it; the download is written to the audit log with the name and size, never the content.
 */
export async function readBackup(
  db: Db,
  context: RequestContext,
  name: string,
): Promise<{ bytes: Buffer; name: string }> {
  if (
    !/^[A-Za-z0-9._-]{1,120}$/.test(name) ||
    !/\.(dump|sql|gz|tar)$/i.test(name) ||
    name.includes('..')
  ) {
    throw new AppError('NOT_FOUND');
  }
  const full = path.join(BACKUP_DIR, name);
  let bytes: Buffer;
  try {
    const info = await stat(full);
    if (!info.isFile() || info.size > 200_000_000) throw new AppError('NOT_FOUND');
    bytes = await readFile(full);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('NOT_FOUND');
  }
  await writeAudit(db, context, {
    action: 'system.backup_downloaded',
    entityType: 'backup',
    entityId: name,
    after: { sizeBytes: bytes.length },
  });
  return { bytes, name };
}
