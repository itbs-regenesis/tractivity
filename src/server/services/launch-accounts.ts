import { and, eq, sql } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { usernameFor } from '@/domain/store-list';
import { normalizeUsername } from '@/domain/username';
import { type RequestContext, writeAudit } from '../audit/audit';
import { revokeAllSessions } from '../auth/sessions';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import { changeUsername, createUser, updateUser } from './users';

/*
 * The accounts of the launch (R13). One function decides what the target state needs and does it
 * through the same services as the screens (so each action is audited, sessions end, passwords and
 * history stay with the account). It is safe to run again: what is right is left alone, and it never
 * deletes or deactivates an account unless a flag says so.
 */

export const LAUNCH = {
  superadmin: { username: 'superadmin', fullName: 'Superadmin' },
  andiar: { fullName: 'Andiar Rinanda Agastya' },
  managers: [
    { username: 'ari.sulistianti', fullName: 'Ari Sulistianti' },
    { username: 'dominico.adityo', fullName: 'Dominico Adityo' },
  ],
  das: [
    { username: 'bobi.sakadewo', fullName: 'Bobi Sakadewo' },
    { username: 'desi', fullName: 'Desi' },
    { username: 'nino', fullName: 'Nino' },
    { username: 'sekti', fullName: 'Sekti' },
    { username: 'syafika.yahya', fullName: 'Syafika Yahya' },
  ],
  defaultSpvName: 'Sigit Pratomo',
} as const;

export type LaunchOptions = {
  apply: boolean;
  /** The real name of the SPV; the username is derived from it. */
  spvName?: string | undefined;
  /** The username of the owner's own account that becomes Andiar (for example "super-administrator"). */
  adopt?: string | undefined;
  deactivateDa?: boolean | undefined;
  activateDa?: boolean | undefined;
};

export type LaunchCredential = { role: string; username: string; password: string };
export type LaunchAccountRow = {
  role: string;
  username: string;
  fullName: string;
  active: boolean;
};
export type LaunchReport = {
  applied: boolean;
  /** One line per thing found or done, in order. */
  lines: string[];
  /** Why nothing was done, when something is wrong (several SPV, a taken username, a wrong role). */
  problems: string[];
  credentials: LaunchCredential[];
  /** Every real account after the run (or as it is now in a plan), without any password. */
  accounts: LaunchAccountRow[];
};

type Row = typeof users.$inferSelect;
type Action = { line: string; run: () => Promise<void> };

const CONTEXT: RequestContext = { requestId: 'launch-accounts', ip: null, actorUserId: null };
// the command line acts as the Superadmin; its id is not a user, so no "self" rule applies to it
const ACTOR = { id: 'cli', role: 'SUPERADMIN' as UserRole };

async function byUsername(db: Db, username: string): Promise<Row | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.username})`, normalizeUsername(username)));
  return row;
}

/** Switches an account on or off. Not through updateUser: a DA without a region yet may be switched. */
async function setActive(db: Db, row: Row, isActive: boolean, reason: string, now: Date) {
  await db.transaction(async (tx) => {
    await tx.update(users).set({ isActive, updatedAt: now }).where(eq(users.id, row.id));
    if (!isActive) await revokeAllSessions(tx, row.id, now);
    await writeAudit(tx, CONTEXT, {
      action: 'user.updated',
      entityType: 'user',
      entityId: row.id,
      before: { isActive: row.isActive },
      after: { isActive, sessionsRevoked: !isActive },
      reason,
    });
  });
}

export async function runLaunchAccounts(
  db: Db,
  options: LaunchOptions,
  now = new Date(),
): Promise<LaunchReport> {
  if (options.deactivateDa && options.activateDa) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'activateDa', message: 'cannot_both' }],
    });
  }
  const lines: string[] = [];
  const problems: string[] = [];
  const actions: Action[] = [];
  const credentials: LaunchCredential[] = [];

  const create = (
    account: { username: string; fullName: string },
    role: UserRole,
    note: string,
  ) => {
    actions.push({
      line: `${role.padEnd(10)} ${account.username}: ${note}`,
      run: async () => {
        const made = await createUser(
          db,
          CONTEXT,
          ACTOR,
          { username: account.username, fullName: account.fullName, role },
          { allowNoRegion: true },
        );
        credentials.push({ role, username: account.username, password: made.temporaryPassword });
      },
    });
  };

  /** Makes sure an account exists with this role and full name; renames the full name when it differs. */
  const ensure = async (account: { username: string; fullName: string }, role: UserRole) => {
    const found = await byUsername(db, account.username);
    if (!found) {
      create(account, role, `will be created (${account.fullName})`);
      return;
    }
    if (found.role !== role) {
      problems.push(
        `${account.username} has the role ${found.role}, the launch expects ${role}. Change it on the Pengguna page, then run again.`,
      );
      return;
    }
    if (found.fullName !== account.fullName) {
      actions.push({
        line: `${role.padEnd(10)} ${account.username}: full name "${found.fullName}" becomes "${account.fullName}"`,
        run: async () => {
          await updateUser(db, CONTEXT, ACTOR, found.id, { fullName: account.fullName }, now);
        },
      });
      return;
    }
    lines.push(`${role.padEnd(10)} ${account.username}: already right`);
  };

  /** Renames the full name and the username of an account through the services of the screens. */
  const rename = (
    found: Row,
    fullName: string,
    username: string,
    reason: string,
    label: string,
  ) => {
    actions.push({
      line: `${found.role.padEnd(10)} ${found.username} (${found.fullName}) ${label} ${username} (${fullName})`,
      run: async () => {
        if (found.username !== username) {
          await changeUsername(db, CONTEXT, ACTOR, found.id, { username, reason }, now);
        }
        if (found.fullName !== fullName) {
          await updateUser(db, CONTEXT, ACTOR, found.id, { fullName }, now);
        }
      },
    });
  };

  // ---- the Superadmin
  await ensure(LAUNCH.superadmin, 'SUPERADMIN');

  // ---- Andiar: adopt the owner's own account, never create a second person
  const andiarUsername = usernameFor(LAUNCH.andiar.fullName);
  const andiar = await byUsername(db, andiarUsername);
  const adoptName = options.adopt ? normalizeUsername(options.adopt) : null;
  const adoptee = adoptName ? await byUsername(db, adoptName) : undefined;
  if (adoptName && adoptee) {
    if (andiar && andiar.id !== adoptee.id) {
      problems.push(
        `Cannot adopt ${adoptName}: the username ${andiarUsername} already belongs to another account.`,
      );
    } else if (adoptee.role !== 'MANAGER') {
      problems.push(`Cannot adopt ${adoptName}: it is a ${adoptee.role}, expected a MANAGER.`);
    } else {
      rename(
        adoptee,
        LAUNCH.andiar.fullName,
        andiarUsername,
        'Revision 8 launch: the owner account takes the real name',
        'becomes',
      );
    }
  } else if (adoptName && !adoptee) {
    if (andiar) lines.push(`MANAGER    ${andiarUsername}: already adopted (${adoptName} is gone)`);
    else
      problems.push(`Cannot adopt ${adoptName}: no such account and no ${andiarUsername} either.`);
  } else if (andiar) {
    await ensure({ username: andiarUsername, fullName: LAUNCH.andiar.fullName }, 'MANAGER');
  } else {
    // no adoption asked and no Andiar yet: do not guess; a duplicate person must not appear
    const candidate = await byUsername(db, 'super-administrator');
    if (candidate) {
      problems.push(
        `There is no ${andiarUsername} yet, but the account ${candidate.username} exists. Run again with --adopt ${candidate.username} so the owner is one account.`,
      );
    } else {
      create(
        { username: andiarUsername, fullName: LAUNCH.andiar.fullName },
        'MANAGER',
        'will be created',
      );
    }
  }

  // ---- the other Managers
  for (const manager of LAUNCH.managers) await ensure(manager, 'MANAGER');

  // ---- the SPV: the only one, whatever its current name is
  const spvName = (options.spvName ?? LAUNCH.defaultSpvName).trim();
  const spvUsername = usernameFor(spvName);
  const spvs = await db
    .select()
    .from(users)
    .where(and(eq(users.role, 'SPV'), eq(users.isDummy, false)));
  if (spvs.length > 1) {
    problems.push(
      `There are ${spvs.length} SPV accounts (${spvs.map((s) => s.username).join(', ')}); the launch expects exactly one. Switch the others off first.`,
    );
  } else if (spvs.length === 1 && spvs[0]) {
    const spv = spvs[0];
    const taken = await byUsername(db, spvUsername);
    if (taken && taken.id !== spv.id) {
      problems.push(
        `Cannot rename the SPV: the username ${spvUsername} belongs to another account.`,
      );
    } else if (spv.username === spvUsername && spv.fullName === spvName) {
      lines.push(`SPV        ${spvUsername}: already right`);
    } else {
      rename(
        spv,
        spvName,
        spvUsername,
        'Revision 8 launch: the SPV takes the real name',
        'becomes',
      );
    }
  } else {
    create({ username: spvUsername, fullName: spvName }, 'SPV', `will be created (${spvName})`);
  }

  // ---- the five DA
  for (const da of LAUNCH.das) await ensure(da, 'BA');

  // ---- switching the DA on or off, only when asked
  if (options.deactivateDa || options.activateDa) {
    const want = Boolean(options.activateDa);
    for (const da of LAUNCH.das) {
      const found = await byUsername(db, da.username);
      if (!found) {
        // created in this run (an apply), or missing in a plan: a new account starts active
        if (!want) {
          actions.push({
            line: `BA         ${da.username}: will be switched off after it is created`,
            run: async () => {
              const made = await byUsername(db, da.username);
              if (made?.isActive) {
                await setActive(
                  db,
                  made,
                  false,
                  'Revision 8 launch: DA switched off until the start date',
                  now,
                );
              }
            },
          });
        }
        continue;
      }
      if (found.isActive === want) {
        lines.push(`BA         ${da.username}: already ${want ? 'active' : 'switched off'}`);
        continue;
      }
      actions.push({
        line: `BA         ${da.username}: will be ${want ? 'switched on' : 'switched off (signed out everywhere)'}`,
        run: () =>
          setActive(
            db,
            found,
            want,
            want
              ? 'Revision 8 launch: DA start date reached'
              : 'Revision 8 launch: DA switched off until the start date',
            now,
          ),
      });
    }
  }

  const report: LaunchReport = {
    applied: false,
    lines,
    problems,
    credentials,
    accounts: [],
  };

  if (problems.length === 0) {
    for (const action of actions) {
      if (options.apply) await action.run();
      report.lines.push(
        options.apply
          ? action.line.replace(/will be/g, 'was').replace(/ becomes /, ' became ')
          : action.line,
      );
    }
    report.applied = options.apply;
  } else {
    // nothing is changed when anything is wrong: the plan is shown so the problem can be read
    for (const action of actions) report.lines.push(`${action.line} (not done: see the problems)`);
  }

  const all = await db
    .select({
      role: users.role,
      username: users.username,
      fullName: users.fullName,
      active: users.isActive,
    })
    .from(users)
    .where(eq(users.isDummy, false));
  const order: Record<string, number> = { SUPERADMIN: 0, MANAGER: 1, SPV: 2, BA: 3 };
  report.accounts = all.sort(
    (a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.username.localeCompare(b.username),
  );
  return report;
}
