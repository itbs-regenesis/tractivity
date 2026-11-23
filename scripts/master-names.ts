// Sets OUR (Regenesis) names for stores and products from the owner's CSV files (R1, D149).
//   pnpm master:names                       plan only (changes nothing)
//   pnpm master:names -- --apply            sets the names
//   pnpm master:names -- --template         writes both CSV files from the database, keeping what
//                                           the existing files already say, so the gaps are visible
// Options: --stores <file> (default data-history/prep/master_nama_toko.csv)
//          --products <file> (default data-history/prep/master_nama_produk.csv)
// Rows are matched by the Guardian name. The plan refuses duplicates, lists unknown Guardian names
// and lists every item that still has no Regenesis name. Running it twice changes nothing the
// second time.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import postgres from 'postgres';
import { type NameKind, nameKey, nameTemplateCsv, readNameFile } from '../src/domain/master-names';
import { createDb } from '../src/server/db/client';
import {
  applyMasterNames,
  loadNameItems,
  planMasterNames,
} from '../src/server/services/master-names';

const flag = (name: string) => process.argv.includes(`--${name}`);
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`master:names: ${message}\n`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) fail('DATABASE_URL is not set');

const FILES: Record<NameKind, { label: string; file: string }> = {
  OUTLET: {
    label: 'Stores',
    file: arg('stores') ?? 'data-history/prep/master_nama_toko.csv',
  },
  PRODUCT: {
    label: 'Products',
    file: arg('products') ?? 'data-history/prep/master_nama_produk.csv',
  },
};
const apply = flag('apply');
const template = flag('template');

const client = postgres(url, { max: 2, onnotice: () => {} });
const db = createDb(client);
const context = { requestId: 'master-names', ip: null, actorUserId: null };
let exitCode = 0;
try {
  for (const kind of ['OUTLET', 'PRODUCT'] as const) {
    const { label, file } = FILES[kind];
    out(`\n== ${label} (${file})`);

    if (template) {
      const items = await loadNameItems(db, kind);
      // keep what an existing file already says about a name the database does not have yet
      const hints = new Map<string, string>();
      if (existsSync(file)) {
        for (const row of readNameFile(readFileSync(file, 'utf8')).rows) {
          if (row.regenesisName) hints.set(nameKey(row.guardianName), row.regenesisName);
        }
      }
      const merged = items.map((item) => {
        const hint = hints.get(nameKey(item.guardianName));
        const current = nameKey(item.name) === nameKey(item.guardianName);
        return current && hint ? { ...item, name: hint } : item;
      });
      writeFileSync(file, nameTemplateCsv(kind, merged), 'utf8');
      const gaps = merged.filter((i) => nameKey(i.name) === nameKey(i.guardianName)).length;
      out(`  wrote ${items.length} rows, ${gaps} still without a Regenesis name`);
      const known = new Set(items.map((i) => nameKey(i.guardianName)));
      const lost = [...hints.keys()].filter((k) => !known.has(k));
      if (lost.length > 0)
        out(
          `  note: ${lost.length} name(s) in the old file are not in the database and were left out`,
        );
      continue;
    }

    if (!existsSync(file)) {
      out('  file not found, skipped');
      continue;
    }
    const { read, plan, total } = await planMasterNames(db, kind, readFileSync(file, 'utf8'));
    if (read.fileIssues.length > 0) {
      for (const issue of read.fileIssues) out(`  FILE PROBLEM: ${issue}`);
      exitCode = 1;
      continue;
    }
    out(
      `  rows in file ${read.rows.length}, items in database ${total}: to set ${plan.sets.length}, already set ${plan.unchanged}, blank ${plan.blank}`,
    );
    for (const set of plan.sets) out(`  set   ${set.guardianName}  ->  ${set.to}`);
    for (const row of plan.unknownGuardian)
      out(`  UNKNOWN GUARDIAN NAME line ${row.line}: ${row.guardianName}`);
    for (const dup of plan.duplicates) out(`  DUPLICATE line ${dup.line}: ${dup.message}`);
    out(`  still without a Regenesis name after this plan: ${plan.stillMissing.length}`);
    for (const item of plan.stillMissing) out(`    - ${item.guardianName}`);
    if (!plan.ok) {
      out('  refused: fix the duplicates above first');
      exitCode = 1;
      continue;
    }
    if (apply) {
      const done = await applyMasterNames(db, context, kind, plan);
      out(`  applied: ${done.renamed} renamed`);
    }
  }
  if (!apply && !template) out('\nNothing changed. Run again with --apply to set the names.');
} finally {
  await client.end({ timeout: 5 });
}
process.exit(exitCode);
