// Loads the real Uriage store coverage list (an Excel file with a "COVERAGE BA" sheet: store, area,
// BA) into the database as regions, outlets and BA accounts, through the same importers the
// Manager uses on the Data master and Pengguna pages (so every row is audited).
//   pnpm master:import -- "List toko URIAGE STORE.xlsx"                       (checks only)
//   pnpm master:import -- "List toko URIAGE STORE.xlsx" --apply [--credentials-out kredensial.csv]
// The Excel file and the credentials file are real data: keep them out of git (they are ignored).
// Temporary passwords are printed once and written only where you ask; they are not stored.
import { writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import postgres from 'postgres';
import { planStoreList, readStoreListGrid } from '../src/domain/store-list';
import { createDb } from '../src/server/db/client';
import { importBas, importOutlets, importRegions } from '../src/server/services/org';

const file = process.argv[2];
const apply = process.argv.includes('--apply');
const outIndex = process.argv.indexOf('--credentials-out');
const credentialsOut = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
const url = process.env.DATABASE_URL;

function fail(message: string): never {
  process.stderr.write(`master:import: ${message}\n`);
  process.exit(1);
}
if (!file || file.startsWith('--')) fail('give the path of the Excel file');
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
await workbook.xlsx.readFile(file);
const sheet = workbook.getWorksheet('COVERAGE BA');
if (!sheet) fail('the file has no sheet named "COVERAGE BA"');
const grid: string[][] = [];
sheet.eachRow({ includeEmpty: true }, (row, number) => {
  grid[number - 1] = Array.from({ length: 3 }, (_, i) => cellText(row.getCell(i + 1).value));
});
for (let i = 0; i < grid.length; i++) grid[i] ??= ['', '', ''];

const plan = planStoreList(readStoreListGrid(grid));
const out = (line: string) => process.stdout.write(`${line}\n`);
out(`regions ${plan.regions.length}, outlets ${plan.outlets}, BA accounts ${plan.bas.length}`);
for (const s of plan.skipped) out(`  skipped (${s.reason}): ${s.store}`);
for (const w of plan.warnings) out(`  warning: ${w.ba}: ${w.message}`);
for (const b of plan.bas)
  out(`  BA ${b.username} (${b.fullName}), region ${b.region}, listed at ${b.store}`);

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sql);
  const context = { requestId: 'cli', ip: null, actorUserId: null };
  const actor = { id: 'cli', role: 'MANAGER' as const };
  const dryRun = !apply;
  const regions = await importRegions(db, context, plan.regionsCsv, dryRun);
  // A check rolls back, so outlets and BAs cannot see regions that the check just "created"
  const regionsAreNew = dryRun && regions.created > 0;
  const none = { created: 0, updated: 0, issues: [], credentials: [] };
  const outlets = regionsAreNew ? none : await importOutlets(db, context, plan.outletsCsv, dryRun);
  const bas = regionsAreNew
    ? none
    : await importBas(db, context, actor, plan.basCsv, dryRun, new Date());
  const report = (name: string, r: { created: number; updated: number; issues: unknown[] }) =>
    out(
      `${dryRun ? 'check' : 'done'} ${name}: ${r.created} new, ${r.updated} updated, ${r.issues.length} problems`,
    );
  report('regions', regions);
  report('outlets', outlets);
  report('BA accounts', bas);
  const problems = [...regions.issues, ...outlets.issues, ...bas.issues];
  if (problems.length > 0) fail(`problems: ${JSON.stringify(problems)}`);
  if (regionsAreNew) out('Outlets and BAs are checked once the regions exist (run with --apply).');
  if (dryRun) out('Nothing was saved. Add --apply to save.');
  else if (bas.credentials.length > 0) {
    out('\nTemporary passwords (shown once, each BA must change theirs at the first sign in):');
    for (const c of bas.credentials) out(`  ${c.username}  ${c.temporaryPassword}`);
    if (credentialsOut) {
      const lines = [
        'username,temporary_password',
        ...bas.credentials.map((c) => `${c.username},${c.temporaryPassword}`),
      ];
      writeFileSync(credentialsOut, `${lines.join('\n')}\n`, { mode: 0o600 });
      out(`Written to ${credentialsOut}. Hand them out, then delete that file.`);
    }
  }
} finally {
  await sql.end({ timeout: 5 });
}
