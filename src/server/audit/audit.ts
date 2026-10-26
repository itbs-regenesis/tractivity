import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { auditLog } from '../db/schema';

/** Who and where a change came from. Built once per request. */
export type RequestContext = {
  requestId: string | null;
  ip: string | null;
  actorUserId: string | null;
};

export type AuditEntry = {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** Why, for actions that need a reason (corrections, voids, retroactive changes). */
  reason?: string | null;
};

/**
 * Appends one audit record. Call it inside the same transaction as the change it describes so
 * the two commit or roll back together. Never put passwords, tokens or hashes in before/after.
 */
export async function writeAudit(
  db: Db | Tx,
  context: RequestContext,
  entry: AuditEntry,
): Promise<void> {
  await db.insert(auditLog).values({
    id: newId(),
    actorUserId: context.actorUserId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    reason: entry.reason ?? null,
    ip: context.ip,
    requestId: context.requestId,
  });
}
