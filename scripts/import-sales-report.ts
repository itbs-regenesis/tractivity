// Imports one month of a DA sales report workbook (one line per DA, store, date and product) as
// history (Revision 9, D168), or as sales of days after the launch that were never recorded in the
// app (--late-entry, D179). Default is a CHECK: it plans, compares with the database and prints a
// report, writes nothing.
//
//   pnpm history:sales -- --file "<file>.xlsx" --maps data-history/prep/oktober --month 2026-10 \
//       --report-out data-history/report-oktober.md
//   pnpm history:sales -- ... --apply --backup-done        (writes; read the report first)
//   pnpm history:sales -- --file "<file>.xlsx" --maps data-history/prep/desember-awal --sheet DATA \
//       --month 2026-12 --late-entry
//
// --file-prices stores the price per unit of each line (SALES divided by QTY), so these sales are
// valued as the file says even where the list price differs (D180). The list price does not change.
//
// Options: --sheet <name> (default RAW), --importer <username> (default superadmin),
// --go-live <YYYY-MM-DD> (default 2026-11-23; every imported day must be before it).
// Each DA and date becomes one closed work day (10:00 to 22:00 Jakarta time) with one sale holding
// the products of that day; no stock count, no traffic, and no prices unless asked. Running it twice writes nothing
// new: every record has a fixed id. A day that already exists for the DA (from the form history or
// from the app) is reported and left alone.
//
// --late-entry is for a live server: every date must be on or after the go live date and before
// today (Jakarta). It only inserts. A day the DA opened without any sale receives the sale; a day
// that already has sales is left alone; no alert is changed. Demo accounts may exist in the database,
// but the import refuses to write a sale to one.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import postgres from 'postgres';
import { businessDateOf, parseBusinessDate } from '../src/domain/dates';
import { planSalesReport } from '../src/domain/history/sales-report';
import type { SpvPlan } from '../src/domain/history/spv';
import { createDb } from '../src/server/db/client';
import {
  importHistory,
  plannedSaleValue,
  settleHistoryAnomalies,
} from '../src/server/services/history-import';
import { readMaps, readSheet } from './lib/history-xlsx';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`history:sales: ${message}\n`);
  process.exit(1);
}

const file = arg('file');
const mapsDir = arg('maps');
const month = arg('month');
if (!file || !mapsDir || !month) fail('give --file, --maps and --month (YYYY-MM)');
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail('--month must look like 2026-10');
const apply = flag('apply');
const lateEntry = flag('late-entry');
const filePrices = flag('file-prices');
const goLive = arg('go-live') ?? '2026-11-23';
try {
  parseBusinessDate(goLive);
} catch {
  fail('--go-live must be a real date (YYYY-MM-DD)');
}
if (apply && !flag('backup-done')) {
  fail('--apply needs --backup-done: take a full backup and copy it off the server first');
}

const plan = planSalesReport(await readSheet(file, arg('sheet') ?? 'RAW'), readMaps(mapsDir), {
  month,
  filePrices,
});
const dates = plan.shifts.map((s) => s.businessDate).sort();
const first = dates[0];
const lastDate = dates[dates.length - 1];
if (!lateEntry && lastDate && lastDate >= goLive) {
  fail(
    `the report reaches ${lastDate}, which is not before the go live date ${goLive} (for days after the launch use --late-entry)`,
  );
}
if (lateEntry) {
  const today = businessDateOf(new Date());
  if (first && first < goLive) fail(`--late-entry: ${first} is before the go live date ${goLive}`);
  if (lastDate && lastDate >= today) {
    fail(`--late-entry: ${lastDate} is not over yet (today is ${today})`);
  }
}

const lines: string[] = [];
const say = (line = '') => {
  lines.push(line);
  out(line);
};
const title = lateEntry ? 'penjualan DA yang belum tercatat' : 'penjualan DA';
say(
  `# Laporan impor ${title} ${month} (${apply ? 'DITERAPKAN' : 'pemeriksaan, tidak ada yang ditulis'})`,
);
say();
say(`Berkas: ${file.split(/[\\/]/).pop()}. Rentang: ${first ?? '-'} sampai ${lastDate ?? '-'}.`);
say(
  `Baris bulan lain (tidak dibaca): ${plan.otherMonths}. Baris kosong: ${plan.emptyRows}. Harga dan nilai di berkas tidak ditulis: nilai di aplikasi memakai harga daftar pada tanggal jual.`,
);
say();
const count = (kind: string) => plan.outcomes.filter((o) => o.outcome === kind).length;
say('## Rencana');
say(
  `- Baris dibaca: ${plan.outcomes.length} (diimpor ${count('DIIMPOR')}, dilewati ${count('DILEWATI')}, konflik ${count('KONFLIK')})`,
);
say(`- Hari kerja: ${plan.shifts.length}, total ${plan.units} unit`);
const perDa = new Map<string, { days: number; units: number }>();
for (const s of plan.shifts) {
  const row = perDa.get(s.baUsername) ?? { days: 0, units: 0 };
  row.days++;
  row.units += s.sold.reduce((n, l) => n + l.qty, 0);
  perDa.set(s.baUsername, row);
}
say();
say('| DA | Hari kerja | Unit |');
say('|---|---:|---:|');
for (const [da, v] of [...perDa.entries()].sort()) say(`| ${da} | ${v.days} | ${v.units} |`);
const problems = plan.outcomes.filter((o) => o.outcome !== 'DIIMPOR');
if (problems.length > 0) {
  say();
  say('## Baris yang tidak diimpor');
  for (const p of problems) {
    say(
      `- Baris ${p.sourceRow} (${p.daName}, ${p.businessDate ?? '-'}): ${p.outcome}, ${p.reason}`,
    );
  }
}
say();

const url = process.env.DATABASE_URL;
if (!url) {
  if (apply) fail('DATABASE_URL is not set');
  say('DATABASE_URL tidak diisi: hanya rencana yang diperiksa, basis data belum dibandingkan.');
} else if (plan.shifts.length === 0) {
  say('Tidak ada hari kerja untuk diimpor.');
} else {
  const sql = postgres(url, { max: 2, onnotice: () => {} });
  try {
    const [demo] = await sql`select count(*)::int as n from users where is_dummy`;
    if (!lateEntry && (demo?.n ?? 0) > 0) {
      const text = 'basis data masih memuat data demo (is_dummy).';
      if (apply) fail(text);
      say(`Catatan: ${text}`);
      say();
    }
    const db = createDb(sql);
    const now = new Date();
    const batchId = `${lateEntry ? 'late' : 'sales'}-${month}-${now.toISOString().slice(0, 19).replace(/[:T]/g, '')}`;
    const importer = arg('importer') ?? 'superadmin';
    // the workbook has no SPV visits; the importer account stands in for the SPV name it resolves
    const noSpv: SpvPlan = { visits: [], outcomes: [], emptyRows: 0 };
    const report = await importHistory(
      db,
      {
        da: plan,
        spv: noSpv,
        importerUsername: importer,
        spvUsername: importer,
        goLive,
        files: { da: file.split(/[\\/]/).pop() ?? file, spv: '-' },
        batchId,
        now,
        lateEntry,
      },
      apply,
      // a refused apply wrote nothing; say why without a stack trace
    ).catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
    if (report.missing.length > 0) {
      say('## Nama yang tidak ada di basis data (harus diselesaikan dulu)');
      for (const m of report.missing) say(`- ${m.kind}: ${m.name}`);
      say();
    }
    if (report.problems.length > 0) {
      say('## Masalah pemetaan (harus diselesaikan dulu)');
      for (const problem of report.problems) say(`- ${problem}`);
      say();
    }
    const c = report.created;
    say(`## ${apply ? 'Dibuat' : 'Akan dibuat'}`);
    say(`- Hari kerja ${c.shifts}, penjualan ${c.sales} (${c.saleItems} baris produk)`);
    say(`- Sudah ada dari impor sebelumnya (dilewati): hari kerja ${report.alreadyThere.shifts}`);
    if (report.attached.length > 0) {
      say();
      say(
        `## Hari yang sudah dibuka DA tanpa penjualan (penjualan ${apply ? 'ditambahkan' : 'akan ditambahkan'} ke hari itu)`,
      );
      for (const d of report.attached) {
        say(`- ${d.businessDate}, ${d.ba}, ${d.outlet}: ${d.units} unit`);
      }
    }
    if (report.untouched.length > 0) {
      say();
      say('## Hari yang sudah punya penjualan di aplikasi (dibiarkan, tidak ditambah)');
      for (const d of report.untouched) {
        say(
          `- ${d.businessDate}, ${d.ba}, ${d.outlet}: di aplikasi ${d.appUnits} unit, di berkas ${d.fileUnits} unit`,
        );
      }
    }
    if (report.blocked.length > 0) {
      say();
      say('## Hari yang terhalang hari kerja lain (dibiarkan, tidak ditimpa)');
      for (const b of report.blocked) say(`- Baris ${b.sourceRow}: ${b.reason}`);
    }
    if (report.missing.length === 0 && plan.shifts.length > 0) {
      const values = await plannedSaleValue(db, plan.shifts);
      const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
      say();
      say(
        filePrices
          ? '## Nilai rencana: berkas dibanding aplikasi (harga per unit diambil dari berkas)'
          : '## Nilai rencana: berkas dibanding harga daftar di aplikasi',
      );
      say(
        `| DA | Unit | Nilai di berkas | ${filePrices ? 'Nilai di aplikasi' : 'Nilai harga daftar'} | Selisih |`,
      );
      say('|---|---:|---:|---:|---:|');
      const totals = { units: 0, file: 0, app: 0, unpriced: 0 };
      for (const [da, v] of [...perDa.entries()].sort()) {
        const mine = values.filter((x) => x.ba === da);
        const appValue = mine.reduce((n, x) => n + x.valueIdr, 0);
        const fileValue = mine.reduce(
          (n, x) => n + (plan.fileValueIdr[`${x.ba}|${x.businessDate}`] ?? 0),
          0,
        );
        totals.units += v.units;
        totals.file += fileValue;
        totals.app += appValue;
        totals.unpriced += mine.reduce((n, x) => n + x.unpriced, 0);
        say(
          `| ${da} | ${v.units} | ${rupiah(fileValue)} | ${rupiah(appValue)} | ${rupiah(appValue - fileValue)} |`,
        );
      }
      say(
        `| **Total** | ${totals.units} | ${rupiah(totals.file)} | ${rupiah(totals.app)} | ${rupiah(totals.app - totals.file)} |`,
      );
      if (totals.unpriced > 0) say(`Unit tanpa harga daftar: ${totals.unpriced}.`);
    }
    if (apply && report.applied && first && !lateEntry) {
      const [who] =
        await sql`select id from users where lower(username) = ${importer.toLowerCase()}`;
      const settled = await settleHistoryAnomalies(db, {
        from: first,
        goLive,
        batchId,
        actorUserId: (who?.id as string | undefined) ?? null,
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
  // the folder is mounted from the server and may belong to another user than the container's; the
  // import is finished by now, so a report that cannot be saved must not look like a failed run
  try {
    mkdirSync(dirname(reportOut), { recursive: true });
    writeFileSync(reportOut, `${lines.join('\n')}\n`);
    out(`\nLaporan ditulis ke ${reportOut}`);
  } catch (error) {
    out(
      `\nLaporan TIDAK bisa disimpan ke ${reportOut} (${error instanceof Error ? error.message : error}). Isinya ada di layar di atas; hasil impor tidak terpengaruh.`,
    );
  }
}
