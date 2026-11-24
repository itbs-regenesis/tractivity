import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { auditLog } from '../../src/server/db/schema';
import { runLaunchAccounts } from '../../src/server/services/launch-accounts';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 8, R13: the accounts of the launch. A scratch database holds the state the owner
 * described: a Superadmin, two Managers, the owner's own account "super-administrator", an SPV
 * created as "john.doe" and the five DA.
 */
let scratch: ScratchDatabase;
let client: ReturnType<typeof postgres>;
let db: Db;

beforeAll(async () => {
  scratch = await createScratchDatabase('launchacc', '0010_revision_8_classification');
  client = postgres(scratch.url, { max: 3, onnotice: () => {} });
  db = createDb(client);
});
afterAll(async () => {
  await client.end({ timeout: 5 });
  await scratch.dispose();
});

const HASH = 'argon2-hash-that-must-stay-the-same';
async function person(username: string, fullName: string, role: string, isActive = true) {
  const id = newId();
  await scratch.sql`insert into users (id, username, full_name, role, password_hash, is_active)
    values (${id}, ${username}, ${fullName}, ${role}, ${HASH}, ${isActive})`;
  return id;
}
async function session(userId: string) {
  await scratch.sql`insert into sessions (id, user_id, token_hash, expires_at, last_seen_at)
    values (${newId()}, ${userId}, ${`h${newId()}`}, now() + interval '1 day', now())`;
}

/** The state before the launch: what the owner told us exists. */
async function reset() {
  await scratch.sql`delete from sessions`;
  await scratch.sql`delete from audit_log where true`.catch(() => undefined);
  await scratch.sql`delete from ba_regions`;
  await scratch.sql`delete from users`;
  await person('superadmin', 'Superadmin', 'SUPERADMIN');
  await person('super-administrator', 'Super Administrator', 'MANAGER');
  await person('ari.sulistianti', 'Ari Sulistianti', 'MANAGER');
  await person('dominico.adityo', 'Dominico Adityo', 'MANAGER');
  await person('john.doe', 'John Doe', 'SPV');
  await person('bobi.sakadewo', 'Bobi Sakadewo', 'BA');
  await person('desi', 'Desi', 'BA');
  await person('nino', 'Nino', 'BA');
  await person('sekti', 'Sekti', 'BA'); // no region, as on the server
  await person('syafika.yahya', 'Syafika Yahya', 'BA');
}
beforeEach(reset);

const usernames = async () =>
  (await scratch.sql`select username from users order by username`).map(
    (r) => r.username as string,
  );

describe('the plan', () => {
  it('changes nothing, says what would happen and shows no password', async () => {
    const before = await usernames();
    const report = await runLaunchAccounts(db, { apply: false, adopt: 'super-administrator' });
    expect(report.problems).toEqual([]);
    expect(report.applied).toBe(false);
    const text = report.lines.join('\n');
    expect(text).toContain('john.doe (John Doe) becomes sigit.pratomo (Sigit Pratomo)');
    expect(text).toContain(
      'super-administrator (Super Administrator) becomes andiar.rinanda.agastya (Andiar Rinanda Agastya)',
    );
    expect(await usernames()).toEqual(before);
    expect(JSON.stringify(report.accounts)).not.toContain('argon2');
    expect(report.credentials).toEqual([]);
  });
});

describe('applying', () => {
  it('renames the SPV found by its role and adopts the owner account, keeping password and history', async () => {
    const spvId = (await scratch.sql`select id from users where username = 'john.doe'`)[0]
      ?.id as string;
    const ownerId = (
      await scratch.sql`select id from users where username = 'super-administrator'`
    )[0]?.id as string;
    await session(spvId);
    await session(ownerId);

    const report = await runLaunchAccounts(db, {
      apply: true,
      adopt: 'super-administrator',
    });
    expect(report.problems).toEqual([]);
    expect(report.applied).toBe(true);

    const rows =
      await scratch.sql`select id, username, full_name, password_hash from users where id in (${spvId}, ${ownerId})`;
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[spvId]).toMatchObject({
      username: 'sigit.pratomo',
      full_name: 'Sigit Pratomo',
      password_hash: HASH,
    });
    expect(byId[ownerId]).toMatchObject({
      username: 'andiar.rinanda.agastya',
      full_name: 'Andiar Rinanda Agastya',
      password_hash: HASH,
    });

    // sessions of both accounts ended, and each change is in the audit log with a reason
    const stillOpen =
      await scratch.sql`select count(*)::int as n from sessions where revoked_at is null`;
    expect(stillOpen[0]?.n).toBe(0);
    const changes = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'user.username_changed'));
    expect(changes.map((c) => (c.after as { username: string }).username).sort()).toEqual([
      'andiar.rinanda.agastya',
      'sigit.pratomo',
    ]);
    expect(changes.every((c) => (c.reason ?? '').length > 3)).toBe(true);
    const names = await db.select().from(auditLog).where(eq(auditLog.action, 'user.updated'));
    expect(names.length).toBeGreaterThanOrEqual(2);

    // the final table has the owner, the three Managers, one SPV, five DA, no password
    expect(report.accounts.map((a) => `${a.role}:${a.username}`)).toEqual([
      'SUPERADMIN:superadmin',
      'MANAGER:andiar.rinanda.agastya',
      'MANAGER:ari.sulistianti',
      'MANAGER:dominico.adityo',
      'SPV:sigit.pratomo',
      'BA:bobi.sakadewo',
      'BA:desi',
      'BA:nino',
      'BA:sekti',
      'BA:syafika.yahya',
    ]);
  });

  it('handles an SPV that was already renamed by an earlier plan, and is idempotent', async () => {
    await scratch.sql`update users set username = 'sigit.purnomo', full_name = 'Sigit Purnomo' where username = 'john.doe'`;
    const first = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(first.problems).toEqual([]);
    expect((await usernames()).includes('sigit.pratomo')).toBe(true);

    const second = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(second.problems).toEqual([]);
    expect(second.lines.every((l) => l.includes('already'))).toBe(true);
    expect(second.credentials).toEqual([]);
  });

  it('uses another name for the SPV when asked', async () => {
    const report = await runLaunchAccounts(db, {
      apply: true,
      adopt: 'super-administrator',
      spvName: 'Sigit Pratomo Jr',
    });
    expect(report.problems).toEqual([]);
    expect((await usernames()).includes('sigit.pratomo.jr')).toBe(true);
  });

  it('creates what is missing, prints its temporary password once, and leaves the rest alone', async () => {
    await scratch.sql`delete from users where username = 'nino'`;
    const report = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(report.problems).toEqual([]);
    expect(report.credentials.map((c) => c.username)).toEqual(['nino']);
    expect(report.credentials[0]?.password.length).toBeGreaterThan(8);
    const [row] = await scratch.sql`select must_change_password from users where username = 'nino'`;
    expect(row?.must_change_password).toBe(true);
    // the table lists the account but never the password
    expect(JSON.stringify(report.accounts)).not.toContain(report.credentials[0]?.password ?? 'x');
  });
});

describe('what stops it', () => {
  it('fails clearly, and changes nothing, when there is more than one SPV', async () => {
    await person('other.spv', 'Other SPV', 'SPV');
    const before = await usernames();
    const report = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(report.applied).toBe(false);
    expect(report.problems.join(' ')).toMatch(/2 SPV accounts/);
    expect(await usernames()).toEqual(before);
  });

  it('fails when the new SPV login belongs to another account', async () => {
    await person('sigit.pratomo', 'Someone Else', 'BA');
    const report = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(report.problems.join(' ')).toContain('sigit.pratomo belongs to another account');
    expect((await usernames()).includes('john.doe')).toBe(true);
  });

  it('fails when Andiar already exists as another account, and asks for --adopt otherwise', async () => {
    await person('andiar.rinanda.agastya', 'Andiar Rinanda Agastya', 'MANAGER');
    const adopt = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(adopt.problems.join(' ')).toContain('already belongs to another account');

    await scratch.sql`delete from users where username = 'andiar.rinanda.agastya'`;
    const forgot = await runLaunchAccounts(db, { apply: true });
    expect(forgot.problems.join(' ')).toContain('--adopt super-administrator');
    expect((await usernames()).includes('andiar.rinanda.agastya')).toBe(false);
  });

  it('creates Andiar only when there is no owner account to adopt', async () => {
    await scratch.sql`delete from users where username = 'super-administrator'`;
    const report = await runLaunchAccounts(db, { apply: true });
    expect(report.problems).toEqual([]);
    expect(report.credentials.map((c) => c.username)).toEqual(['andiar.rinanda.agastya']);
  });

  it('refuses an account that has the wrong role, instead of changing it', async () => {
    await scratch.sql`update users set role = 'SPV' where username = 'ari.sulistianti'`;
    const report = await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(report.problems.join(' ')).toMatch(/ari.sulistianti has the role SPV/);
  });
});

describe('the DA switch', () => {
  it('switches the five DA off and on, ends their sessions, and works for a DA without a region', async () => {
    const desi = (await scratch.sql`select id from users where username = 'desi'`)[0]?.id as string;
    await session(desi);
    const off = await runLaunchAccounts(db, {
      apply: true,
      adopt: 'super-administrator',
      deactivateDa: true,
    });
    expect(off.problems).toEqual([]);
    const active =
      await scratch.sql`select username, is_active from users where role = 'BA' order by username`;
    expect(active.every((r) => r.is_active === false)).toBe(true);
    expect(
      (
        await scratch.sql`select count(*)::int as n from sessions where user_id = ${desi} and revoked_at is null`
      )[0]?.n,
    ).toBe(0);
    // nothing else was switched off
    const others =
      await scratch.sql`select count(*)::int as n from users where role <> 'BA' and is_active = false`;
    expect(others[0]?.n).toBe(0);

    const again = await runLaunchAccounts(db, {
      apply: true,
      adopt: 'super-administrator',
      deactivateDa: true,
    });
    const switchLines = again.lines.filter((l) => l.startsWith('BA') && l.includes('switched'));
    expect(switchLines).toHaveLength(5);
    expect(switchLines.every((l) => l.includes('already switched off'))).toBe(true);

    const on = await runLaunchAccounts(db, {
      apply: true,
      adopt: 'super-administrator',
      activateDa: true,
    });
    expect(on.problems).toEqual([]);
    const after = await scratch.sql`select is_active from users where role = 'BA'`;
    expect(after.every((r) => r.is_active === true)).toBe(true);
    const log = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'user.updated'), eq(auditLog.entityId, desi)));
    expect(log.length).toBeGreaterThanOrEqual(2);
  });

  it('does not switch anybody without the flag, and refuses both flags together', async () => {
    await scratch.sql`update users set is_active = false where username = 'desi'`;
    await runLaunchAccounts(db, { apply: true, adopt: 'super-administrator' });
    expect(
      (await scratch.sql`select is_active from users where username = 'desi'`)[0]?.is_active,
    ).toBe(false);
    await expect(
      runLaunchAccounts(db, { apply: true, deactivateDa: true, activateDa: true }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('the command line', () => {
  it('prints a plan, writes created passwords to a file only when asked, and never prints a password in the table', async () => {
    await scratch.sql`delete from users where username = 'nino'`;
    const dir = mkdtempSync(path.join(tmpdir(), 'launch-'));
    const file = path.join(dir, 'akun.csv');
    const env = { ...process.env, DATABASE_URL: scratch.url };
    const run = (args: string[]) =>
      execFileSync(
        process.execPath,
        ['node_modules/tsx/dist/cli.mjs', 'scripts/launch-accounts.ts', ...args],
        { env, encoding: 'utf8' },
      );
    try {
      const plan = run(['--adopt', 'super-administrator']);
      expect(plan).toContain('plan only');
      expect(plan).toContain('Nothing changed');
      expect(existsSync(file)).toBe(false);

      const applied = run(['--apply', '--adopt', 'super-administrator', '--credentials-out', file]);
      expect(applied).toContain('Temporary passwords (shown once)');
      const csv = readFileSync(file, 'utf8');
      expect(csv).toMatch(/^role,username,temporary_password\r?\nBA,nino,/);
      const password = csv.trim().split('\n')[1]?.split(',')[2]?.trim() ?? '';
      // the password is printed once above the table and never inside the table
      const table = applied.slice(applied.indexOf('Accounts (no passwords)'));
      expect(table).not.toContain(password);
      if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
