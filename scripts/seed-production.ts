// SEED 2, for going live (D137): leaves only data that is real. It removes every demo record and
// then makes sure what a real installation needs exists. Nothing real is touched.
//   pnpm seed:production                 shows what would happen (changes nothing)
//   pnpm seed:production -- --apply      does it (asks for no confirmation: read the plan first)
// Steps, in order:
//   1. report: demo rows by kind, and the real accounts that will remain
//   2. purge every row flagged is_dummy (the test accounts, UJI SISTEM, QA work days, scorecards...)
//   3. base data: the 31 SKUs, the scorecard questions, the store classes and variables
//   4. check: at least one active Manager and one active Superadmin, and no demo row left
// It needs the schema owner (MIGRATOR_DATABASE_URL) because the app role may not delete.
// Seed 1, for the pilot and QA, is `pnpm seed:pilot`.
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { seedProducts } from '../src/server/seed/base';
import { purgeDummy } from '../src/server/seed/purge';
import { ensureClassificationDefaults } from '../src/server/services/classification';
import { ensureScorecardDefaults } from '../src/server/services/scorecards';

const appUrl = process.env.DATABASE_URL;
const ownerUrl = process.env.MIGRATOR_DATABASE_URL;
const apply = process.argv.includes('--apply');
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`seed:production: ${message}\n`);
  process.exit(1);
}
if (!appUrl || !ownerUrl) fail('DATABASE_URL and MIGRATOR_DATABASE_URL must be set');

const owner = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const app = postgres(appUrl, { max: 2, onnotice: () => {} });
try {
  out(
    apply
      ? 'seed:production: applying'
      : 'seed:production: plan only (add --apply to change the data)',
  );

  const real =
    await owner`select username, role, is_active from users where not is_dummy order by role, username`;
  out(`\nReal accounts that stay (${real.length}):`);
  for (const u of real)
    out(`  ${String(u.role).padEnd(10)} ${u.username}${u.is_active ? '' : ' (inactive)'}`);

  const plan = await purgeDummy(owner, { dryRun: true });
  const rows = Object.entries(plan).filter(([, n]) => n > 0);
  out(
    `\nDemo data to remove: ${rows.length === 0 ? 'none' : rows.map(([k, n]) => `${k} ${n}`).join(', ')}`,
  );

  if (!apply) {
    out('\nNothing changed. Run again with --apply when the plan looks right.');
  } else {
    const done = await purgeDummy(owner);
    out(`\nRemoved: ${JSON.stringify(done)}`);

    const db = createDb(app);
    const products = await seedProducts(db);
    if (products.issues.length > 0) fail(`product seed has ${products.issues.length} issue(s)`);
    await ensureScorecardDefaults(db);
    await ensureClassificationDefaults(db);
    out(
      `Base data: products created ${products.created}, updated ${products.updated}; scorecard questions and store classes ensured`,
    );

    const left = await purgeDummy(owner, { dryRun: true });
    const remaining = Object.values(left).reduce((sum, n) => sum + n, 0);
    const [managers] =
      await owner`select count(*)::int as n from users where role = 'MANAGER' and is_active and not is_dummy`;
    const [supers] =
      await owner`select count(*)::int as n from users where role = 'SUPERADMIN' and is_active and not is_dummy`;
    out(
      `\nCheck: demo rows left ${remaining}, active Managers ${managers?.n}, active Superadmins ${supers?.n}`,
    );
    if (remaining > 0) fail('demo rows are still there');
    if (!managers?.n || !supers?.n)
      fail(
        'there must be an active Manager and an active Superadmin (pnpm pilot:update, pnpm manager:create)',
      );
    out(
      '\nReady for production. Next: delete secrets/*.csv after the passwords are handed over, and run docker/ops/doctor.sh.',
    );
  }
} finally {
  await owner.end({ timeout: 5 });
  await app.end({ timeout: 5 });
}
