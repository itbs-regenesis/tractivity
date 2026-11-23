import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { addDays, businessDateOf, monthBounds, type YearMonth } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { looksLikePivot, readRows, suggestMapping } from '@/domain/guardian/grid';
import type { ColumnMapping } from '@/domain/guardian/mapping';
import { matchName, type NameCandidate } from '@/domain/guardian/match';
import { type NameKind, normalizeName } from '@/domain/guardian/names';
import { reconcile, verifiedSummary } from '@/domain/guardian/reconcile';
import type {
  MappingDto,
  MatchSummaryDto,
  NameMatchDto,
  ReconciliationDto,
  ReportDto,
  UploadResultDto,
} from '@/lib/api-schemas-guardian';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  guardianReportRows,
  guardianReports,
  importTemplates,
  nameAliases,
  outlets,
  products,
  reconciliationResults,
  saleItems,
  sales,
  users,
} from '../db/schema';
import { readWorkbook } from '../guardian/sheet';
import { getSettings } from './settings';

type ReportRow = typeof guardianReports.$inferSelect;

const PREVIEW_ROWS = 20;
const MAX_ISSUES_SHOWN = 50;

async function toReportDto(db: Db | Tx, row: ReportRow): Promise<ReportDto> {
  const [uploader] = await db
    .select({ name: users.fullName })
    .from(users)
    .where(eq(users.id, row.uploadedBy));
  return {
    id: row.id,
    month: row.month as YearMonth,
    fileName: row.fileName,
    status: row.status as ReportDto['status'],
    rowCount: row.rowCount,
    uploadedByName: uploader?.name ?? '',
    createdAt: row.createdAt.toISOString(),
    finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : null,
  };
}

async function loadReport(db: Db | Tx, id: string): Promise<ReportRow> {
  const [row] = await db.select().from(guardianReports).where(eq(guardianReports.id, id));
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

export async function listReports(db: Db): Promise<ReportDto[]> {
  const rows = await db
    .select()
    .from(guardianReports)
    .orderBy(desc(guardianReports.createdAt))
    .limit(100);
  return Promise.all(rows.map((r) => toReportDto(db, r)));
}

export async function listTemplates(db: Db | Tx) {
  const rows = await db.select().from(importTemplates).orderBy(asc(importTemplates.name));
  return rows.map((r) => ({ id: r.id, name: r.name, mapping: r.mapping as MappingDto }));
}

/** Step 1: reads the file and keeps the sheet. Nothing is matched until the columns are mapped. */
export async function uploadReport(
  db: Db,
  context: RequestContext,
  input: {
    month: string;
    fileName: string;
    bytes: Uint8Array;
    /** The sheet to read, when the workbook has several. */
    sheet?: string | undefined;
    /** Read the file again into this report instead of making a new one (another sheet). */
    replace?: string | undefined;
  },
): Promise<UploadResultDto> {
  const { grid, sheets, sheet } = await readWorkbook(input.bytes, input.fileName, input.sheet);
  const suggestion = suggestMapping(grid);
  const id = input.replace ?? newId();
  await db.transaction(async (tx) => {
    if (input.replace) {
      const existing = await loadReport(tx, input.replace);
      if (existing.status !== 'UPLOADED' && existing.status !== 'MAPPED') {
        throw new AppError('IMPORT_STATE', { status: existing.status });
      }
      await tx.delete(guardianReportRows).where(eq(guardianReportRows.reportId, id));
      await tx
        .update(guardianReports)
        .set({
          month: input.month,
          fileName: input.fileName,
          status: 'UPLOADED',
          grid,
          mapping: null,
          rowCount: grid.length,
        })
        .where(eq(guardianReports.id, id));
    } else {
      await tx.insert(guardianReports).values({
        id,
        month: input.month,
        fileName: input.fileName,
        status: 'UPLOADED',
        grid,
        rowCount: grid.length,
        uploadedBy: context.actorUserId as string,
      });
    }
    await writeAudit(tx, context, {
      action: input.replace ? 'guardian.reuploaded' : 'guardian.uploaded',
      entityType: 'guardian_report',
      entityId: id,
      after: { month: input.month, fileName: input.fileName, rows: grid.length, sheet },
    });
  });
  const report = await loadReport(db, id);
  return {
    report: await toReportDto(db, report),
    preview: grid.slice(0, PREVIEW_ROWS),
    columnCount: Math.max(...grid.slice(0, 50).map((r) => r.length)),
    suggestion: suggestion.mapping,
    suggestionComplete: suggestion.complete,
    templates: await listTemplates(db),
    sheets,
    sheet,
    pivot: looksLikePivot(grid),
  };
}

export async function getUpload(db: Db, id: string): Promise<UploadResultDto> {
  const report = await loadReport(db, id);
  if (!report.grid) throw new AppError('IMPORT_STATE', { status: report.status });
  const suggestion = suggestMapping(report.grid);
  return {
    report: await toReportDto(db, report),
    preview: report.grid.slice(0, PREVIEW_ROWS),
    columnCount: Math.max(...report.grid.slice(0, 50).map((r) => r.length)),
    suggestion: (report.mapping as MappingDto | null) ?? suggestion.mapping,
    suggestionComplete: report.mapping !== null || suggestion.complete,
    templates: await listTemplates(db),
    sheets: [],
    sheet: null,
    pivot: looksLikePivot(report.grid),
  };
}

// ---- matching -----------------------------------------------------------------------------------

type Candidates = {
  /** Matching is against the GUARDIAN name (D149); `ours` carries our name for display. */
  outlets: NameCandidate[];
  products: NameCandidate[];
  ours: Map<string, string>;
  aliases: Record<NameKind, Map<string, string>>;
};

async function loadCandidates(db: Db | Tx): Promise<Candidates> {
  const [outletRows, productRows, aliasRows] = await Promise.all([
    db.select({ id: outlets.id, name: outlets.guardianName, ours: outlets.name }).from(outlets),
    db.select({ id: products.id, name: products.guardianName, ours: products.name }).from(products),
    db.select().from(nameAliases),
  ]);
  const aliases: Candidates['aliases'] = { OUTLET: new Map(), PRODUCT: new Map() };
  for (const a of aliasRows) {
    const target = a.kind === 'OUTLET' ? a.outletId : a.productId;
    if (target) aliases[a.kind as NameKind].set(a.aliasNorm, target);
  }
  const ours = new Map<string, string>();
  for (const row of [...outletRows, ...productRows]) ours.set(row.id, row.ours);
  return {
    outlets: outletRows.map(({ id, name }) => ({ id, name })),
    products: productRows.map(({ id, name }) => ({ id, name })),
    ours,
    aliases,
  };
}

/** "Guardian name (our name)" when the two differ, so a person can tell what was matched. */
function describeTarget(guardian: string | undefined, ours: string | undefined): string | null {
  if (!guardian) return null;
  return ours && ours.toLowerCase() !== guardian.toLowerCase() ? `${guardian} (${ours})` : guardian;
}

/** Step 2: applies the column mapping, turns the sheet into rows and matches the names. */
export async function applyMapping(
  db: Db,
  context: RequestContext,
  reportId: string,
  mapping: MappingDto,
  saveTemplateAs: string | undefined,
): Promise<MatchSummaryDto> {
  await db.transaction(async (tx) => {
    const report = await loadReport(tx, reportId);
    if (report.status !== 'UPLOADED' && report.status !== 'MAPPED') {
      throw new AppError('IMPORT_STATE', { status: report.status });
    }
    if (!report.grid) throw new AppError('IMPORT_STATE', { status: report.status });
    if (mapping.outlet < 0 || mapping.product < 0 || mapping.qty < 0) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'mapping', message: 'incomplete' }],
      });
    }
    const columns = new Set([mapping.outlet, mapping.product, mapping.qty]);
    if (columns.size < 3) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'mapping', message: 'duplicate_column' }],
      });
    }
    const read = readRows(report.grid, mapping as ColumnMapping, report.month);
    const { rows } = read;
    if (rows.length === 0) {
      // say what was looked for, not only that nothing was found (R5)
      const byReason: Record<string, number> = {};
      for (const issue of read.issues) byReason[issue.reason] = (byReason[issue.reason] ?? 0) + 1;
      throw new AppError('GUARDIAN_NO_ROWS', {
        month: report.month,
        headerLine: mapping.headerRow + 1,
        lines: Math.max(0, report.grid.length - mapping.headerRow - 1),
        monthsFound: read.summary.months,
        outsideMonth: read.summary.outsideMonthRows,
        totals: read.summary.subtotalRows,
        problems: byReason,
        hasDateColumn: mapping.date !== null,
      });
    }

    const candidates = await loadCandidates(tx);
    const margin = (await getSettings(tx)).guardian_match_margin;
    const outletMatch = new Map<string, string | null>();
    const productMatch = new Map<string, string | null>();
    for (const row of rows) {
      if (!outletMatch.has(row.rawOutlet)) {
        const m = matchName(
          row.rawOutlet,
          'OUTLET',
          candidates.outlets,
          candidates.aliases.OUTLET,
          { margin },
        );
        outletMatch.set(row.rawOutlet, m.status === 'exact' || m.status === 'auto' ? m.id : null);
      }
      if (!productMatch.has(row.rawProduct)) {
        const m = matchName(
          row.rawProduct,
          'PRODUCT',
          candidates.products,
          candidates.aliases.PRODUCT,
          { margin },
        );
        productMatch.set(row.rawProduct, m.status === 'exact' || m.status === 'auto' ? m.id : null);
      }
    }

    await tx.delete(guardianReportRows).where(eq(guardianReportRows.reportId, reportId));
    const values = rows.map((row) => ({
      id: newId(),
      reportId,
      rowNo: row.rowNo,
      rawOutlet: row.rawOutlet,
      rawProduct: row.rawProduct,
      qty: row.qty,
      rowDate: row.rowDate,
      outletId: outletMatch.get(row.rawOutlet) ?? null,
      productId: productMatch.get(row.rawProduct) ?? null,
    }));
    for (let i = 0; i < values.length; i += 1000) {
      await tx.insert(guardianReportRows).values(values.slice(i, i + 1000));
    }
    await tx
      .update(guardianReports)
      .set({ mapping: mapping as ColumnMapping, status: 'MAPPED', rowCount: rows.length })
      .where(eq(guardianReports.id, reportId));

    if (saveTemplateAs) {
      const [existing] = await tx
        .select({ id: importTemplates.id })
        .from(importTemplates)
        .where(sql`lower(${importTemplates.name}) = ${saveTemplateAs.toLowerCase()}`);
      if (existing) {
        await tx
          .update(importTemplates)
          .set({ mapping: mapping as ColumnMapping })
          .where(eq(importTemplates.id, existing.id));
      } else {
        await tx.insert(importTemplates).values({
          id: newId(),
          name: saveTemplateAs,
          mapping: mapping as ColumnMapping,
          createdBy: context.actorUserId as string,
        });
      }
    }
    await writeAudit(tx, context, {
      action: 'guardian.mapped',
      entityType: 'guardian_report',
      entityId: reportId,
      after: { mapping, rows: rows.length },
    });
  });
  return matchSummary(db, reportId);
}

/** The state of name matching: what matched by itself and what still needs a person's answer. */
export async function matchSummary(db: Db, reportId: string): Promise<MatchSummaryDto> {
  const report = await loadReport(db, reportId);
  if (!report.mapping || !report.grid) {
    // After finalization the sheet is gone; the summary is then built from the stored rows only.
    if (report.status === 'UPLOADED') throw new AppError('IMPORT_STATE', { status: report.status });
  }
  const rows = await db
    .select()
    .from(guardianReportRows)
    .where(eq(guardianReportRows.reportId, reportId));
  const candidates = await loadCandidates(db);
  const margin = (await getSettings(db)).guardian_match_margin;
  const read =
    report.grid && report.mapping
      ? readRows(report.grid, report.mapping as ColumnMapping, report.month)
      : null;
  const issues = read?.issues ?? [];

  const group = (kind: NameKind): NameMatchDto[] => {
    const pool = kind === 'OUTLET' ? candidates.outlets : candidates.products;
    const names = new Map(pool.map((c) => [c.id, c.name]));
    const map = new Map<string, { rows: number; qty: number; id: string | null }>();
    for (const row of rows) {
      const raw = kind === 'OUTLET' ? row.rawOutlet : row.rawProduct;
      const id = kind === 'OUTLET' ? row.outletId : row.productId;
      const entry = map.get(raw) ?? { rows: 0, qty: 0, id };
      entry.rows += 1;
      entry.qty += row.qty;
      map.set(raw, entry);
    }
    return [...map.entries()]
      .map(([raw, entry]) => {
        const matched = entry.id !== null;
        const suggestions = matched
          ? []
          : matchName(raw, kind, pool, candidates.aliases[kind], { margin }).suggestions;
        return {
          kind,
          raw,
          rows: entry.rows,
          qty: entry.qty,
          matched,
          targetId: entry.id,
          targetName: entry.id
            ? describeTarget(names.get(entry.id), candidates.ours.get(entry.id))
            : null,
          suggestions,
        };
      })
      .sort(
        (a, b) =>
          Number(a.matched) - Number(b.matched) || b.qty - a.qty || a.raw.localeCompare(b.raw),
      );
  };
  return {
    report: await toReportDto(db, report),
    rowCount: rows.length,
    issues: issues.slice(0, MAX_ISSUES_SHOWN),
    issueCount: issues.length,
    setAside: {
      subtotalRows: read?.summary.subtotalRows ?? 0,
      outsideMonthRows: read?.summary.outsideMonthRows ?? 0,
      returnRows: read?.summary.returnRows ?? 0,
      filledDown: read?.summary.filledDown ?? 0,
      months: read?.summary.months ?? [],
    },
    outlets: group('OUTLET'),
    products: group('PRODUCT'),
    unmatchedRows: rows.filter((r) => r.outletId === null || r.productId === null).length,
  };
}

/** A person's answer for one name: which outlet or product it is. Remembered for next month. */
export async function confirmMatch(
  db: Db,
  context: RequestContext,
  reportId: string,
  input: { kind: NameKind; raw: string; targetId: string | null },
): Promise<MatchSummaryDto> {
  await db.transaction(async (tx) => {
    const report = await loadReport(tx, reportId);
    if (report.status !== 'MAPPED') throw new AppError('IMPORT_STATE', { status: report.status });
    const aliasNorm = normalizeName(input.raw, input.kind);
    const column =
      input.kind === 'OUTLET' ? guardianReportRows.rawOutlet : guardianReportRows.rawProduct;
    const idColumn = input.kind === 'OUTLET' ? 'outletId' : 'productId';

    if (input.targetId) {
      const pool = input.kind === 'OUTLET' ? outlets : products;
      const [target] = await tx
        .select({ id: pool.id })
        .from(pool)
        .where(eq(pool.id, input.targetId));
      if (!target)
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'targetId', message: 'unknown' }],
        });
      await tx
        .update(guardianReportRows)
        .set({ [idColumn]: input.targetId })
        .where(and(eq(guardianReportRows.reportId, reportId), eq(column, input.raw)));
      await tx
        .insert(nameAliases)
        .values({
          id: newId(),
          kind: input.kind,
          aliasNorm,
          outletId: input.kind === 'OUTLET' ? input.targetId : null,
          productId: input.kind === 'PRODUCT' ? input.targetId : null,
          createdBy: context.actorUserId as string,
        })
        .onConflictDoUpdate({
          target: [nameAliases.kind, nameAliases.aliasNorm],
          set: {
            outletId: input.kind === 'OUTLET' ? input.targetId : null,
            productId: input.kind === 'PRODUCT' ? input.targetId : null,
          },
        });
    } else {
      await tx
        .update(guardianReportRows)
        .set({ [idColumn]: null })
        .where(and(eq(guardianReportRows.reportId, reportId), eq(column, input.raw)));
      await tx
        .delete(nameAliases)
        .where(and(eq(nameAliases.kind, input.kind), eq(nameAliases.aliasNorm, aliasNorm)));
    }
    await writeAudit(tx, context, {
      action: 'guardian.match_confirmed',
      entityType: 'guardian_report',
      entityId: reportId,
      after: { kind: input.kind, raw: input.raw, targetId: input.targetId },
    });
  });
  return matchSummary(db, reportId);
}

// ---- reconciliation -----------------------------------------------------------------------------

/** Claimed units per outlet, product and DA in a month (voided sales left out). */
export async function claimsForMonth(db: Db | Tx, month: YearMonth) {
  const { start, end } = monthBounds(month);
  const first = businessDateOf(start);
  const last = addDays(businessDateOf(end), -1);
  return db
    .select({
      outletId: sales.outletId,
      productId: saleItems.productId,
      baId: sales.baId,
      claimed: sql<number>`sum(${saleItems.qty})::int`,
    })
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(gte(sales.businessDate, first), lte(sales.businessDate, last), isNull(sales.voidedAt)),
    )
    .groupBy(sales.outletId, saleItems.productId, sales.baId);
}

/**
 * Step 3: reconciles the DA' claims for the month with the report and marks the report FINAL. An
 * earlier final report of the same month is replaced. Names left unmatched are not counted: the
 * summary says how many rows that was.
 */
export async function finalizeReport(
  db: Db,
  context: RequestContext,
  reportId: string,
  now: Date,
): Promise<{ report: ReportDto; results: number; ignoredRows: number }> {
  const outcome = await db.transaction(async (tx) => {
    const report = await loadReport(tx, reportId);
    if (report.status !== 'MAPPED') throw new AppError('IMPORT_STATE', { status: report.status });
    const rows = await tx
      .select()
      .from(guardianReportRows)
      .where(eq(guardianReportRows.reportId, reportId));
    const usable = rows.filter(
      (r): r is typeof r & { outletId: string; productId: string } =>
        r.outletId !== null && r.productId !== null,
    );
    const month = report.month as YearMonth;
    const claims = await claimsForMonth(tx, month);
    const results = reconcile(
      claims,
      usable.map((r) => ({ outletId: r.outletId, productId: r.productId, qty: r.qty })),
    );

    await tx
      .update(guardianReports)
      .set({ status: 'REPLACED' })
      .where(and(eq(guardianReports.month, report.month), eq(guardianReports.status, 'FINAL')));
    for (let i = 0; i < results.length; i += 1000) {
      await tx.insert(reconciliationResults).values(
        results.slice(i, i + 1000).map((r) => ({
          id: newId(),
          reportId,
          month: report.month,
          outletId: r.outletId,
          productId: r.productId,
          baId: r.baId,
          claimed: r.claimed,
          guardianQty: r.guardianQty,
          verified: r.verified,
          diff: r.diff,
          status: r.status,
        })),
      );
    }
    await tx
      .update(guardianReports)
      .set({ status: 'FINAL', finalizedAt: now, grid: null })
      .where(eq(guardianReports.id, reportId));
    const overall = verifiedSummary(results);
    await writeAudit(tx, context, {
      action: 'guardian.finalized',
      entityType: 'guardian_report',
      entityId: reportId,
      after: {
        month: report.month,
        results: results.length,
        claimed: overall.claimed,
        verified: overall.verified,
        ignoredRows: rows.length - usable.length,
      },
    });
    return { results: results.length, ignoredRows: rows.length - usable.length };
  });
  return { report: await toReportDto(db, await loadReport(db, reportId)), ...outcome };
}

const baUser = alias(users, 'ba_user');

export async function reconciliation(db: Db, month: YearMonth): Promise<ReconciliationDto> {
  const [report] = await db
    .select()
    .from(guardianReports)
    .where(and(eq(guardianReports.month, month), eq(guardianReports.status, 'FINAL')))
    .orderBy(desc(guardianReports.finalizedAt))
    .limit(1);
  if (!report) {
    return {
      month,
      status: 'SEMENTARA',
      report: null,
      rows: [],
      perBa: [],
      overall: { claimed: 0, verified: 0, ratio: null },
    };
  }
  const rows = await db
    .select({
      result: reconciliationResults,
      outletName: outlets.name,
      outletGuardianName: outlets.guardianName,
      productName: products.name,
      productGuardianName: products.guardianName,
      baName: baUser.fullName,
    })
    .from(reconciliationResults)
    .innerJoin(outlets, eq(outlets.id, reconciliationResults.outletId))
    .innerJoin(products, eq(products.id, reconciliationResults.productId))
    .leftJoin(baUser, eq(baUser.id, reconciliationResults.baId))
    .where(eq(reconciliationResults.reportId, report.id))
    .orderBy(asc(outlets.name), asc(products.name));

  const dtoRows = rows.map(
    ({ result, outletName, outletGuardianName, productName, productGuardianName, baName }) => ({
      outletId: result.outletId,
      outletName,
      outletGuardianName,
      productId: result.productId,
      productName,
      productGuardianName,
      baId: result.baId,
      baName,
      claimed: result.claimed,
      guardianQty: result.guardianQty,
      verified: result.verified,
      diff: result.diff,
      status: result.status as ReconciliationDto['rows'][number]['status'],
    }),
  );
  const perBaMap = new Map<string, { baName: string; claimed: number; verified: number }>();
  for (const r of dtoRows) {
    if (!r.baId) continue;
    const entry = perBaMap.get(r.baId) ?? { baName: r.baName ?? '', claimed: 0, verified: 0 };
    entry.claimed += r.claimed;
    entry.verified += r.verified;
    perBaMap.set(r.baId, entry);
  }
  return {
    month,
    status: 'FINAL',
    report: await toReportDto(db, report),
    rows: dtoRows,
    perBa: [...perBaMap.entries()]
      .map(([baId, e]) => ({ baId, ...e, ratio: e.claimed === 0 ? null : e.verified / e.claimed }))
      .sort((a, b) => a.baName.localeCompare(b.baName)),
    overall: verifiedSummary(dtoRows),
  };
}

/** Verified share per DA and month over all final reports (the per DA, per month view). */
export async function ratioHistory(db: Db) {
  const rows = await db
    .select({
      month: reconciliationResults.month,
      baId: reconciliationResults.baId,
      baName: baUser.fullName,
      claimed: sql<number>`sum(${reconciliationResults.claimed})::int`,
      verified: sql<number>`sum(${reconciliationResults.verified})::int`,
    })
    .from(reconciliationResults)
    .innerJoin(
      guardianReports,
      and(
        eq(guardianReports.id, reconciliationResults.reportId),
        eq(guardianReports.status, 'FINAL'),
      ),
    )
    .innerJoin(baUser, eq(baUser.id, reconciliationResults.baId))
    .groupBy(reconciliationResults.month, reconciliationResults.baId, baUser.fullName)
    .orderBy(desc(reconciliationResults.month), asc(baUser.fullName));
  return {
    items: rows.map((r) => ({
      month: r.month as YearMonth,
      baId: r.baId as string,
      baName: r.baName,
      claimed: r.claimed,
      verified: r.verified,
      ratio: r.claimed === 0 ? null : r.verified / r.claimed,
    })),
  };
}
