// Loads the REAL data of the pilot into an empty (or partly loaded) database, in one command:
//   1. the 31 SKUs of the Guardian retail price list (data/uriage_products_seed.csv) and settings
//   2. regions, outlets and BA accounts from the owner's store list (Excel, sheet "COVERAGE BA")
//   3. the Manager and the SPV (names below, or --manager and --spv)
// It is idempotent: what exists is left alone, only new accounts get a temporary password, and
// every row goes through the same importers and services as the screens, so it is audited.
// It never creates demo data and refuses to run against a database that holds demo data.
//
//   pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx"                      (check only)
//   pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx" --apply --credentials-out secrets/akun-pilot.csv
//   options: --manager "Ari Sulistianti" --spv "John Doe"
// The Excel file and the credentials file are real data: they stay out of git. Temporary passwords
// are printed once and written only where you ask; each person changes theirs at the first sign
// in, and the Manager and the SPV then switch on two factor.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import ExcelJS from 'exceljs';
import postgres from 'postgres';
import { AppError } from '../src/domain/errors';
import { planStoreList, readStoreListGrid, usernameFor } from '../src/domain/store-list';
import { createDb } from '../src/server/db/client';
import { seedProducts } from '../src/server/seed/base';
import { importBas, importOutlets, importRegions } from '../src/server/services/org';
import { createUser } from '../src/server/services/users';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const apply = process.argv.includes('--apply');
const master = arg('master');
const credentialsOut = arg('credentials-out');
const managerName = (arg('manager') ?? 'Ari Sulistianti').trim();
// The SPV's real name is not known yet: a placeholder the Manager can change on the Pengguna page.
const spvName = (arg('spv') ?? 'John Doe').trim();
const url = process.env.DATABASE_URL;

const out = (line: string) => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`pilot:init: ${message}\n`);
  process.exit(1);
}
if (!master) fail('give the store list with --master "<file>.xlsx"');
if (!url) fail('DATABASE_URL is not set');

const cellText = (value: ExcelJS.CellValue): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('text' in value) return String(value.text);
    if ('result' in value) return String(value.result ?? '');
    return String(value);
  }
  return String(value);
};

const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(master);
const sheet = workbook.getWorksheet('COVERAGE BA');
if (!sheet) fail('the file has no sheet named "COVERAGE BA"');
const grid: string[][] = [];
sheet.eachRow({ includeEmpty: true }, (row, number) => {
  grid[number - 1] = Array.from({ length: 3 }, (_, i) => cellText(row.getCell(i + 1).value));
});
for (let i = 0; i < grid.length; i++) grid[i] ??= ['', '', ''];
const plan = planStoreList(readStoreListGrid(grid));

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sql);
  const context = { requestId: 'pilot-init', ip: null, actorUserId: null };
  const actor = { id: 'cli', role: 'MANAGER' as const };

  const [demo] = await sql`select count(*)::int as n from users where is_dummy`;
  if ((demo?.n ?? 0) > 0) {
    const message =
      'the database holds demo data (is_dummy). Run "pnpm purge:dummy" first, or use a new database.';
    // a check only changes nothing, so it may look; loading on top of demo data would mix them
    if (apply) fail(message);
    out(`Note: ${message} (--apply would stop here)`);
    out('');
  }

  out(
    `Store list: ${plan.regions.length} regions, ${plan.outlets} outlets, ${plan.bas.length} BA accounts`,
  );
  for (const s of plan.skipped) out(`  skipped (${s.reason}): ${s.store}`);
  for (const b of plan.bas) out(`  BA ${b.username} (${b.fullName}), region ${b.region}`);
  out(
    `Staff: Manager ${managerName} (${usernameFor(managerName)}), SPV ${spvName} (${usernameFor(spvName)})`,
  );

  const dryRun = !apply;
  if (dryRun) {
    out('\nCheck only, nothing is saved. Add --apply to load it.');
  } else {
    const products = await seedProducts(db);
    if (products.issues.length > 0) fail(`products: ${JSON.stringify(products.issues)}`);
    out(`products: ${products.created} new, ${products.updated} updated`);

    const regions = await importRegions(db, context, plan.regionsCsv, false);
    const outlets = await importOutlets(db, context, plan.outletsCsv, false);
    const bas = await importBas(db, context, actor, plan.basCsv, false, new Date());
    for (const [name, r] of [
      ['regions', regions],
      ['outlets', outlets],
      ['BA accounts', bas],
    ] as const) {
      out(`${name}: ${r.created} new, ${r.updated} updated, ${r.issues.length} problems`);
    }
    const problems = [...regions.issues, ...outlets.issues, ...bas.issues];
    if (problems.length > 0) fail(`problems: ${JSON.stringify(problems)}`);

    const credentials = [...bas.credentials.map((c) => ({ ...c, role: 'BA' }))];
    for (const person of [
      { fullName: managerName, role: 'MANAGER' as const },
      { fullName: spvName, role: 'SPV' as const },
    ]) {
      const username = usernameFor(person.fullName);
      try {
        const created = await createUser(db, context, actor, {
          username,
          fullName: person.fullName,
          role: person.role,
        });
        credentials.push({
          username,
          temporaryPassword: created.temporaryPassword,
          role: person.role,
        });
        out(`${person.role}: ${username} created`);
      } catch (error) {
        if (error instanceof AppError && error.code === 'CONFLICT') {
          out(`${person.role}: ${username} already exists, left alone`);
        } else throw error;
      }
    }

    if (credentials.length > 0) {
      out(
        '\nTemporary passwords (shown once; each person must change theirs at the first sign in):',
      );
      for (const c of credentials)
        out(`  ${c.role.padEnd(7)} ${c.username}  ${c.temporaryPassword}`);
      if (credentialsOut) {
        mkdirSync(dirname(credentialsOut), { recursive: true });
        const lines = [
          'role,username,temporary_password',
          ...credentials.map((c) => `${c.role},${c.username},${c.temporaryPassword}`),
        ];
        writeFileSync(credentialsOut, `${lines.join('\n')}\n`, { mode: 0o600 });
        out(`Written to ${credentialsOut}. Hand them out, then delete that file.`);
      }
    } else {
      out('\nNo new accounts: everything was already there.');
    }
    out('\nThe Manager and the SPV set up two factor (authenticator app) at their first sign in.');
  }
} finally {
  await sql.end({ timeout: 5 });
}
