// Imports the real history of the Dermo Advisor and SPV Google Forms (launch of 2026-11-23).
// Default is a CHECK: it plans, compares with the database and prints a report, writes nothing.
//
//   pnpm history:import -- --da "<file>.xlsx" --spv "<file>.xlsx" --maps data-history/prep \
//       --exclude-da 7,8 --report-out data-history/report-history.md
//   pnpm history:import -- ... --apply --backup-done        (writes; read the report first)
//
// Options: --importer <username> (default superadmin; the account the records are entered under),
// --spv-user <username> (default sigit.purnomo), --go-live <YYYY-MM-DD> (default 2026-11-23).
// It needs DATABASE_URL (the application role) and, to write, a fresh backup (--backup-done) and
// the application stopped, so that no notification can be sent while the alerts of the history
// are being closed. See docs/runbooks/LAUNCH_PRODUCTION.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import postgres from 'postgres';
import { parseBusinessDate } from '../src/domain/dates';
import { planDaHistory } from '../src/domain/history/da';
import { planSpvHistory } from '../src/domain/history/spv';
import { createDb } from '../src/server/db/client';
import { importHistory, settleHistoryAnomalies } from '../src/server/services/history-import';
import { parseRowList, readMaps, readSheet, renderPlans } from './lib/history-xlsx';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`history:import: ${message}\n`);
  process.exit(1);
}

const daFile = arg('da');
const spvFile = arg('spv');
const mapsDir = arg('maps');
if (!daFile || !spvFile || !mapsDir) fail('give --da, --spv and --maps');
const apply = flag('apply');
const goLive = arg('go-live') ?? '2026-11-23';
try {
  parseBusinessDate(goLive);
} catch {
  fail('--go-live must be a real date (YYYY-MM-DD)');
}
if (apply && !flag('backup-done')) {
  fail('--apply needs --backup-done: take a full backup and copy it off the server first');
}

const maps = readMaps(mapsDir);
const da = planDaHistory(await readSheet(daFile, 'Form responses 1'), maps, {
  excludeRows: parseRowList(arg('exclude-da')),
});
const spv = planSpvHistory(await readSheet(spvFile, 'Form responses 1'), maps);

const dates = [...da.shifts.map((s) => s.businessDate), ...da.offDays.map((o) => o.businessDate)];
dates.push(...spv.visits.map((v) => v.businessDate));
dates.sort();
const first = dates[0];
const lastDate = dates[dates.length - 1];
if (!first || !lastDate) fail('the files hold nothing to import');
if (lastDate >= goLive) {
  fail(`history reaches ${lastDate}, which is not before the go live date ${goLive}`);
}

const lines: string[] = [];
const say = (line = '') => {
  lines.push(line);
  out(line);
};
say(`# Laporan impor history (${apply ? 'DITERAPKAN' : 'pemeriksaan, tidak ada yang ditulis'})`);
say();
say(`Rentang tanggal: ${first} sampai ${lastDate}. Tanggal peluncuran: ${goLive}.`);
say();

const url = process.env.DATABASE_URL;
if (!url) {
  if (apply) fail('DATABASE_URL is not set');
  say('DATABASE_URL tidak diisi: hanya rencana yang diperiksa, basis data belum dibandingkan.');
  say();
  for (const l of renderPlans(da, spv)) say(l);
} else {
  const sql = postgres(url, { max: 2, onnotice: () => {} });
  try {
    const [demo] = await sql`select count(*)::int as n from users where is_dummy`;
    if ((demo?.n ?? 0) > 0) {
      const text = 'basis data masih memuat data demo (is_dummy). Jalankan seed:production dulu.';
      if (apply) fail(text);
      say(`Catatan: ${text}`);
      say();
    }
    const db = createDb(sql);
    const now = new Date();
    const batchId = `history-${now.toISOString().slice(0, 19).replace(/[:T]/g, '')}`;
    const report = await importHistory(
      db,
      {
        da,
        spv,
        importerUsername: arg('importer') ?? 'superadmin',
        spvUsername: arg('spv-user') ?? 'sigit.purnomo',
        goLive,
        files: {
          da: daFile.split(/[\\/]/).pop() ?? daFile,
          spv: spvFile.split(/[\\/]/).pop() ?? spvFile,
        },
        batchId,
        now,
      },
      apply,
    );
    if (report.missing.length > 0) {
      say('## Nama yang tidak ada di basis data (harus diselesaikan dulu)');
      for (const m of report.missing) say(`- ${m.kind}: ${m.name}`);
      say();
    }
    const c = report.created;
    say(`## ${apply ? 'Dibuat' : 'Akan dibuat'}`);
    say(
      `- Hari kerja ${c.shifts}, hitung stok ${c.stockCounts}, penjualan ${c.sales} (${c.saleItems} baris produk), laporan traffic ${c.trafficReports}`,
    );
    say(`- Hari libur ${c.nonWorkingDays}`);
    say(`- Scorecard ${c.scorecards}, cek stok toko ${c.stockVisits}, tier toko ${c.tierValues}`);
    const a = report.alreadyThere;
    say(
      `- Sudah ada dari impor sebelumnya (dilewati): hari kerja ${a.shifts}, libur ${a.nonWorkingDays}, scorecard ${a.scorecards}, cek stok ${a.stockVisits}`,
    );
    if (report.blocked.length > 0) {
      say();
      say('## Hari yang terhalang shift lain');
      for (const b of report.blocked) say(`- Baris ${b.sourceRow}: ${b.reason}`);
    }
    if (report.scorecardIssues.length > 0) {
      say();
      say('## Scorecard dengan masalah isian (selain foto)');
      for (const s of report.scorecardIssues) say(`- Baris ${s.sourceRow}: ${s.issues.join(', ')}`);
    }
    say();
    for (const l of renderPlans(da, spv)) say(l);

    if (apply && report.applied) {
      const [importer] =
        await sql`select id from users where lower(username) = ${(arg('importer') ?? 'superadmin').toLowerCase()}`;
      const settled = await settleHistoryAnomalies(db, {
        from: first,
        goLive,
        batchId,
        actorUserId: (importer?.id as string | undefined) ?? null,
        now: new Date(),
      });
      say();
      say(
        `## Peringatan\nDiperiksa ${settled.checked} hari kerja, ${settled.flagged} temuan dihitung, ${settled.ignored} temuan ditandai ABAIKAN (data history).`,
      );
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const reportOut = arg('report-out');
if (reportOut) {
  mkdirSync(dirname(reportOut), { recursive: true });
  writeFileSync(reportOut, `${lines.join('\n')}\n`);
  out(`\nLaporan ditulis ke ${reportOut}`);
}
