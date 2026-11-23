// Brings a database that already holds the pilot data up to Revision 4 (D134). Nothing is lost and
// nothing is loaded twice: every step looks first and leaves what already exists alone.
//   1. renames the placeholder SPV "John Doe" to "Sigit Purnomo" (new login sigit.purnomo, the same
//      password and two factor), so the SPV's records stay with the same account
//   2. adds the BA "Sekti" without a region (the Manager picks the region on the Pengguna page)
//   3. adds the Manager "Dominico Adityo"
//   4. adds the Superadmin account (the administrator of the system)
//   5. adds three test accounts (BA Admin, SPV Admin, Manager Admin) with a test region and three
//      test stores, all flagged as demo data: `pnpm purge:dummy` removes them with the rest
//   pnpm pilot:update                                  (shows the plan, changes nothing)
//   pnpm pilot:update -- --apply [--credentials-out secrets/akun-revisi-4.csv]
//   options: --no-test-accounts, --no-superadmin, --promote <username> (makes an existing account
//   the Superadmin instead of creating a new one, for example the administrator's own Manager account)
// Temporary passwords are printed once (and written to the file when asked, which belongs in
// secrets/, never in git). Each person changes theirs at the first sign in; the Manager, SPV and
// Superadmin accounts then switch on two factor, as everyone does.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { and, eq, or, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { AppError } from '../src/domain/errors';
import { usernameFor } from '../src/domain/store-list';
import { writeAudit } from '../src/server/audit/audit';
import { revokeAllSessions } from '../src/server/auth/sessions';
import { createDb } from '../src/server/db/client';
import { newId } from '../src/server/db/ids';
import { outlets, regions, users } from '../src/server/db/schema';
import { createUser } from '../src/server/services/users';

const flag = (name: string) => process.argv.includes(`--${name}`);
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const url = process.env.DATABASE_URL;
function fail(message: string): never {
  process.stderr.write(`pilot:update: ${message}\n`);
  process.exit(1);
}
if (!url) fail('DATABASE_URL is not set');

const apply = flag('apply');
const out = (line = '') => process.stdout.write(`${line}\n`);

const TEST_REGION = 'UJI SISTEM';
const TEST_STORES = [
  { name: 'Uji Sistem Toko A', city: 'Jakarta' },
  { name: 'Uji Sistem Toko B', city: 'Jakarta' },
  { name: 'Uji Sistem Toko C', city: 'Jakarta' },
];
const TEST_ACCOUNTS = [
  { username: 'manager.admin', fullName: 'Manager Admin', role: 'MANAGER' as const },
  { username: 'spv.admin', fullName: 'SPV Admin', role: 'SPV' as const },
  { username: 'ba.admin', fullName: 'BA Admin', role: 'BA' as const },
];

type Credential = { role: string; username: string; password: string };
const credentials: Credential[] = [];

const sqlClient = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sqlClient);
  const context = { requestId: 'pilot-update', ip: null, actorUserId: null };
  const actor = { id: 'cli', role: 'SUPERADMIN' as const };
  const now = new Date();

  const exists = async (username: string) => {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.username})`, username.toLowerCase()));
    return Boolean(row);
  };

  async function add(
    account: { username: string; fullName: string; role: 'MANAGER' | 'SPV' | 'BA' | 'SUPERADMIN' },
    options: { regionId?: string | null; isDummy?: boolean; allowNoRegion?: boolean } = {},
  ) {
    if (await exists(account.username)) {
      out(`  ${account.role.padEnd(10)} ${account.username}: already exists, left alone`);
      return;
    }
    if (!apply) {
      out(
        `  ${account.role.padEnd(10)} ${account.username}: would be created (${account.fullName})`,
      );
      return;
    }
    try {
      const created = await createUser(
        db,
        context,
        actor,
        {
          username: account.username,
          fullName: account.fullName,
          role: account.role,
          regionId: options.regionId ?? null,
        },
        {
          isDummy: options.isDummy ?? false,
          allowNoRegion: options.allowNoRegion ?? false,
        },
      );
      credentials.push({
        role: account.role,
        username: account.username,
        password: created.temporaryPassword,
      });
      out(`  ${account.role.padEnd(10)} ${account.username}: created`);
    } catch (error) {
      if (error instanceof AppError) fail(`${account.username}: ${error.code}`);
      throw error;
    }
  }

  out(
    apply ? 'pilot:update: applying' : 'pilot:update: plan only (add --apply to change the data)',
  );

  // 1. the SPV placeholder
  out('\nSPV');
  const [placeholder] = await db
    .select({ id: users.id, username: users.username, fullName: users.fullName })
    .from(users)
    .where(
      and(
        eq(users.role, 'SPV'),
        eq(users.isDummy, false),
        or(eq(sql`lower(${users.fullName})`, 'john doe'), eq(users.username, 'john.doe')),
      ),
    );
  const newName = 'Sigit Purnomo';
  const newLogin = usernameFor(newName);
  if (placeholder) {
    if (await exists(newLogin)) {
      out(`  ${placeholder.username}: not renamed, the login ${newLogin} is taken already`);
    } else if (!apply) {
      out(
        `  ${placeholder.username} (${placeholder.fullName}) would become ${newLogin} (${newName})`,
      );
    } else {
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ fullName: newName, username: newLogin, updatedAt: now })
          .where(eq(users.id, placeholder.id));
        await writeAudit(tx, context, {
          action: 'user.updated',
          entityType: 'user',
          entityId: placeholder.id,
          before: { username: placeholder.username, fullName: placeholder.fullName },
          after: { username: newLogin, fullName: newName },
          reason: 'Revision 4: the placeholder name is replaced by the real name',
        });
      });
      out(`  ${placeholder.username} is now ${newLogin} (${newName}); password unchanged`);
    }
  } else if (await exists(newLogin)) {
    out(`  ${newLogin}: already named ${newName}`);
  } else {
    out('  no SPV named "John Doe" found, nothing to rename');
  }

  // 2 and 3. people
  out('\nPeople');
  await add({ username: 'sekti', fullName: 'Sekti', role: 'BA' }, { allowNoRegion: true });
  await add({
    username: usernameFor('Dominico Adityo'),
    fullName: 'Dominico Adityo',
    role: 'MANAGER',
  });

  // 4. the Superadmin: a new account, or an existing one promoted
  const promote = arg('promote')?.trim().toLowerCase();
  if (promote) {
    const [target] = await db
      .select({ id: users.id, role: users.role, fullName: users.fullName })
      .from(users)
      .where(eq(sql`lower(${users.username})`, promote));
    if (!target) {
      out(`  ${promote}: no such account, not promoted`);
    } else if (target.role === 'SUPERADMIN') {
      out(`  ${promote}: already the Superadmin`);
    } else if (!apply) {
      out(`  ${promote} (${target.role}, ${target.fullName}) would become the Superadmin`);
    } else {
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ role: 'SUPERADMIN', updatedAt: now })
          .where(eq(users.id, target.id));
        await revokeAllSessions(tx, target.id, now);
        await writeAudit(tx, context, {
          action: 'user.updated',
          entityType: 'user',
          entityId: target.id,
          before: { role: target.role },
          after: { role: 'SUPERADMIN', sessionsRevoked: true },
          reason: 'Revision 4: the administrator account becomes the Superadmin',
        });
      });
      out(`  ${promote} is now the Superadmin (signed out everywhere, signs in again)`);
    }
  } else if (!flag('no-superadmin')) {
    await add({ username: 'superadmin', fullName: 'Superadmin', role: 'SUPERADMIN' });
  }

  // 5. the test accounts, region and stores
  if (!flag('no-test-accounts')) {
    out('\nTest accounts (flagged as demo data)');
    let regionId: string | null = null;
    const [region] = await db
      .select({ id: regions.id })
      .from(regions)
      .where(eq(sql`lower(${regions.name})`, TEST_REGION.toLowerCase()));
    if (region) {
      regionId = region.id;
      out(`  region ${TEST_REGION}: exists`);
    } else if (apply) {
      regionId = newId();
      await db.insert(regions).values({ id: regionId, name: TEST_REGION, isDummy: true });
      await writeAudit(db, context, {
        action: 'region.created',
        entityType: 'region',
        entityId: regionId,
        after: { name: TEST_REGION, isDummy: true },
      });
      out(`  region ${TEST_REGION}: created`);
    } else {
      out(`  region ${TEST_REGION}: would be created`);
    }
    for (const store of TEST_STORES) {
      const [found] = await db
        .select({ id: outlets.id })
        .from(outlets)
        .where(eq(sql`lower(${outlets.name})`, store.name.toLowerCase()));
      if (found) {
        out(`  store ${store.name}: exists`);
      } else if (apply && regionId) {
        const id = newId();
        await db.insert(outlets).values({
          id,
          regionId,
          name: store.name,
          guardianName: store.name,
          city: store.city,
          isDummy: true,
        });
        await writeAudit(db, context, {
          action: 'outlet.created',
          entityType: 'outlet',
          entityId: id,
          after: { name: store.name, regionId, isDummy: true },
        });
        out(`  store ${store.name}: created`);
      } else {
        out(`  store ${store.name}: would be created`);
      }
    }
    for (const account of TEST_ACCOUNTS) {
      await add(account, { regionId, isDummy: true });
    }
  }

  if (credentials.length > 0) {
    out('\nTemporary passwords (shown once):');
    for (const c of credentials)
      out(`  ${c.role.padEnd(10)} ${c.username.padEnd(18)} ${c.password}`);
    const file = arg('credentials-out');
    if (file) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(
        file,
        [
          'role,username,temporary_password',
          ...credentials.map((c) => `${c.role},${c.username},${c.password}`),
        ].join('\n'),
        { encoding: 'utf8', mode: 0o600 },
      );
      out(
        `\nWritten to ${file}. Keep it out of git and delete it once the passwords are handed over.`,
      );
    }
  }
  if (apply) {
    out('\nThe Manager, SPV and Superadmin accounts set up two factor at their first sign in.');
  }
} finally {
  await sqlClient.end({ timeout: 5 });
}
