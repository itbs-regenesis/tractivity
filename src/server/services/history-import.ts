/**
 * Writes the planned history (src/domain/history) into the database. It was made for the launch of
 * 2026-11-23 and only INSERTS: no record that exists is changed or removed. With `lateEntry` it also
 * takes sales of days AFTER the launch that were never recorded in the app (D179): the database is
 * then live, so a day that already has sales is left alone.
 *
 * Why it does not call the screens' services: those stamp "now" on every record and demand
 * photos, and a history row must keep the time it really happened. Everything else follows the
 * same rules as the services: the same tables, the same checks, one audit entry per work day or
 * visit, and nothing is sent to anybody (no push, no notification log). Re-running is safe:
 * every record has a deterministic client id, and a group that already exists is skipped.
 */
import { and, eq, sql } from 'drizzle-orm';
import { v5 } from 'uuid';
import { addDays, parseBusinessDate } from '@/domain/dates';
import { isLowStock } from '@/domain/field';
import type { DaPlan, DaShiftPlan } from '@/domain/history/da';
import { HISTORY_TIER_VARIABLE, type SpvPlan } from '@/domain/history/spv';
import { scoreScorecard, validateScorecard } from '@/domain/scorecard';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  anomalyFlags,
  nonWorkingDays,
  outlets,
  productPrices,
  products,
  saleCustomers,
  saleItems,
  sales,
  scorecards,
  shifts,
  stockCounts,
  stockVisitItems,
  stockVisits,
  storeVariables,
  storeVariableValues,
  trafficReports,
  users,
} from '../db/schema';
import { recomputeRange } from './anomalies';
import { listScorecardFields } from './scorecards';
import { getSettings } from './settings';

/** Fixed namespace of the deterministic ids of this import. Never change it. */
const NAMESPACE = '6f1c2f0e-6b57-5c0e-9d57-1d1a7a6e5a10';
const uid = (name: string) => v5(name, NAMESPACE);

export type HistoryImportInput = {
  da: DaPlan;
  spv: SpvPlan;
  /** Username of the Manager or Superadmin the records are entered under (created_by). */
  importerUsername: string;
  /** Username of the SPV who signs the scorecards and stock visits. */
  spvUsername: string;
  /** First live business date. History before it is closed off from alerts. */
  goLive: string;
  files: { da: string; spv: string };
  batchId: string;
  now: Date;
  /** Sales of days after the launch that were never recorded in the app (D179). */
  lateEntry?: boolean;
};

export type DayRef = { sourceRow: number; businessDate: string; ba: string; outlet: string };

export type Counts = {
  shifts: number;
  stockCounts: number;
  sales: number;
  saleItems: number;
  trafficReports: number;
  nonWorkingDays: number;
  scorecards: number;
  stockVisits: number;
  tierValues: number;
};
const zero = (): Counts => ({
  shifts: 0,
  stockCounts: 0,
  sales: 0,
  saleItems: 0,
  trafficReports: 0,
  nonWorkingDays: 0,
  scorecards: 0,
  stockVisits: 0,
  tierValues: 0,
});

export type HistoryImportReport = {
  applied: boolean;
  /** Names the plan uses that the database does not know. Any entry blocks --apply. */
  missing: { kind: 'user' | 'outlet' | 'product'; name: string }[];
  /** What was (or would be) created. */
  created: Counts;
  /** Groups skipped because they were imported before. */
  alreadyThere: { shifts: number; scorecards: number; stockVisits: number; nonWorkingDays: number };
  /** Work days skipped because a different shift of that DA or outlet holds the day. */
  blocked: { sourceRow: number; reason: string }[];
  /** Late entry: days the DA had already opened without any sale; the sale is added to that day. */
  attached: (DayRef & { units: number })[];
  /** Late entry: days that already have sales in the app. Nothing is added to them. */
  untouched: (DayRef & { appUnits: number; fileUnits: number })[];
  /** Late entry: a mapping that points at an account or store it must not. Blocks --apply. */
  problems: string[];
  scorecardIssues: { sourceRow: number; issues: string[] }[];
  anomalies: { checked: number; flagged: number; ignored: number } | null;
};

type Lookups = {
  users: Map<string, string>;
  outlets: Map<string, string>;
  products: Map<string, string>;
};

const lower = (text: string) => text.trim().toLowerCase();

async function resolveNames(db: Db | Tx, input: HistoryImportInput) {
  const wantedUsers = new Set<string>([input.importerUsername, input.spvUsername]);
  const wantedOutlets = new Set<string>();
  const wantedProducts = new Set<string>();
  for (const s of input.da.shifts) {
    wantedUsers.add(s.baUsername);
    wantedOutlets.add(s.outletName);
    for (const l of [...s.sold, ...s.opening, ...s.closing]) wantedProducts.add(l.sku);
  }
  for (const o of input.da.offDays) wantedUsers.add(o.baUsername);
  for (const v of input.spv.visits) {
    wantedOutlets.add(v.outletName);
    for (const l of v.stock) wantedProducts.add(l.sku);
  }
  const [u, o, p] = await Promise.all([
    db.select({ id: users.id, name: users.username }).from(users),
    db
      .select({ id: outlets.id, name: outlets.name, guardianName: outlets.guardianName })
      .from(outlets),
    db
      .select({ id: products.id, name: products.name, guardianName: products.guardianName })
      .from(products),
  ]);
  /**
   * The forms use OUR names (the Regenesis names), so a name is looked up in `name` first. The Guardian
   * name is the fallback, for a store or product that has no Regenesis name yet (R13). A name that is
   * one store's own name and another store's Guardian name belongs to the first: our name wins.
   */
  const byName = (rows: { id: string; name: string; guardianName: string }[]) => {
    const map = new Map(rows.map((r) => [lower(r.name), r.id]));
    for (const r of rows) if (!map.has(lower(r.guardianName))) map.set(lower(r.guardianName), r.id);
    return map;
  };
  const lookups: Lookups = {
    users: new Map(u.map((r) => [lower(r.name), r.id])),
    outlets: byName(o),
    products: byName(p),
  };
  const missing: HistoryImportReport['missing'] = [];
  for (const name of wantedUsers) {
    if (!lookups.users.has(lower(name))) missing.push({ kind: 'user', name });
  }
  for (const name of wantedOutlets) {
    if (!lookups.outlets.has(lower(name))) missing.push({ kind: 'outlet', name });
  }
  for (const name of wantedProducts) {
    if (!lookups.products.has(lower(name))) missing.push({ kind: 'product', name });
  }
  return { lookups, missing };
}

function idOf(map: Map<string, string>, name: string): string {
  const id = map.get(lower(name));
  if (!id) throw new Error(`history import: unknown name ${name}`);
  return id;
}

async function ensureTierVariable(tx: Tx, now: Date): Promise<string> {
  const [existing] = await tx
    .select({ id: storeVariables.id })
    .from(storeVariables)
    .where(eq(storeVariables.key, HISTORY_TIER_VARIABLE.key));
  if (existing) return existing.id;
  const id = newId();
  await tx.insert(storeVariables).values({
    id,
    key: HISTORY_TIER_VARIABLE.key,
    label: HISTORY_TIER_VARIABLE.label,
    kind: 'CHOICE',
    unit: null,
    choices: [...HISTORY_TIER_VARIABLE.choices],
    source: 'MANUAL',
    sourceConfig: {},
    sortOrder: 900,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

/** One sale with every product of the day, and a customer record that says it was not asked. */
async function insertSale(
  tx: Tx,
  plan: DaShiftPlan,
  to: {
    key: string;
    shiftId: string;
    baId: string;
    outletId: string;
    importerId: string;
    lookups: Lookups;
  },
): Promise<string> {
  const saleId = newId();
  await tx.insert(sales).values({
    id: saleId,
    clientUuid: uid(`${to.key}:sale`),
    shiftId: to.shiftId,
    baId: to.baId,
    outletId: to.outletId,
    businessDate: plan.businessDate,
    serverTime: plan.saleAt,
    clientTime: null,
    occurredAt: plan.saleAt,
    createdBy: to.importerId,
    isDummy: false,
  });
  await tx.insert(saleItems).values(
    plan.sold.map((l) => ({
      id: newId(),
      saleId,
      productId: idOf(to.lookups.products, l.sku),
      qty: l.qty,
      unitPriceIdr: l.unitPriceIdr ?? null,
    })),
  );
  await tx
    .insert(saleCustomers)
    .values({ saleId, declined: true, name: null, phone: null, recordedAt: plan.saleAt });
  return saleId;
}

/** Real sales must never land on a demo account, a demo store or an account that is not a DA. */
async function lateEntryProblems(db: Db, lookups: Lookups, da: DaPlan): Promise<string[]> {
  const [u, o] = await Promise.all([
    db.select({ id: users.id, role: users.role, isDummy: users.isDummy }).from(users),
    db.select({ id: outlets.id, isDummy: outlets.isDummy }).from(outlets),
  ]);
  const problems = new Set<string>();
  for (const s of da.shifts) {
    const user = u.find((row) => row.id === lookups.users.get(lower(s.baUsername)));
    if (user && user.role !== 'BA') problems.add(`${s.baUsername} bukan akun DA`);
    if (user?.isDummy) problems.add(`${s.baUsername} adalah akun demo`);
    const outlet = o.find((row) => row.id === lookups.outlets.get(lower(s.outletName)));
    if (outlet?.isDummy) problems.add(`${s.outletName} adalah toko demo`);
  }
  return [...problems];
}

/**
 * The value the app will give each planned day: the price of the line when the plan carries one
 * (D180), else the list price of the business date (D172). For the report that is compared with the
 * sales value written in the file. Reads only.
 */
export async function plannedSaleValue(
  db: Db,
  plans: DaShiftPlan[],
): Promise<{ ba: string; businessDate: string; valueIdr: number; unpriced: number }[]> {
  const rows = await db
    .select({ id: products.id, name: products.name, guardianName: products.guardianName })
    .from(products);
  const ids = new Map(rows.map((r) => [lower(r.guardianName), r.id]));
  for (const r of rows) ids.set(lower(r.name), r.id);
  const prices = await db.select().from(productPrices);
  return plans.map((plan) => {
    let valueIdr = 0;
    let unpriced = 0;
    for (const line of plan.sold) {
      const id = ids.get(lower(line.sku));
      const price = prices
        .filter((p) => p.productId === id && p.validFrom <= plan.businessDate)
        .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
      const unit = line.unitPriceIdr ?? price?.priceIdr;
      if (unit === undefined) unpriced += line.qty;
      else valueIdr += unit * line.qty;
    }
    return { ba: plan.baUsername, businessDate: plan.businessDate, valueIdr, unpriced };
  });
}

/**
 * Dry run or apply. A dry run reads the database (to find missing names and records that are
 * already there) and writes nothing. Apply writes everything in ONE transaction: all or nothing.
 */
export async function importHistory(
  db: Db,
  input: HistoryImportInput,
  apply: boolean,
): Promise<HistoryImportReport> {
  const { lookups, missing } = await resolveNames(db, input);
  const report: HistoryImportReport = {
    applied: false,
    missing,
    created: zero(),
    alreadyThere: { shifts: 0, scorecards: 0, stockVisits: 0, nonWorkingDays: 0 },
    blocked: [],
    attached: [],
    untouched: [],
    problems: [],
    scorecardIssues: [],
    anomalies: null,
  };
  if (missing.length > 0) {
    if (apply) throw new Error('history import: names are missing, nothing was written');
    return report;
  }
  if (input.lateEntry) {
    report.problems = await lateEntryProblems(db, lookups, input.da);
    if (report.problems.length > 0) {
      if (apply) {
        throw new Error(`history import: ${report.problems.join('; ')}. Nothing was written`);
      }
      return report;
    }
  }
  const reason = input.lateEntry
    ? 'Data penjualan yang belum tercatat di aplikasi'
    : 'Data history sebelum peluncuran';

  const importerId = idOf(lookups.users, input.importerUsername);
  const spvId = idOf(lookups.users, input.spvUsername);
  const context: RequestContext = {
    requestId: `history:${input.batchId}`,
    ip: null,
    actorUserId: importerId,
  };
  const settings = await getSettings(db);
  const fields = await listScorecardFields(db, false);

  const body = async (tx: Tx, write: boolean) => {
    // ---- Derma Advisor days
    for (const plan of input.da.shifts) {
      const baId = idOf(lookups.users, plan.baUsername);
      const outletId = idOf(lookups.outlets, plan.outletName);
      const key = `history:da:${plan.submittedAt.toISOString()}:${plan.baUsername}`;
      const clientUuid = uid(key);
      const [again] = await tx
        .select({ id: shifts.id })
        .from(shifts)
        .where(eq(shifts.clientUuid, clientUuid));
      if (again) {
        report.alreadyThere.shifts++;
        continue;
      }
      const day = {
        sourceRow: plan.sourceRow,
        businessDate: plan.businessDate,
        ba: plan.baUsername,
        outlet: plan.outletName,
      };
      const fileUnits = plan.sold.reduce((n, l) => n + l.qty, 0);
      if (input.lateEntry) {
        // a sale added to an existing day on an earlier run of this import
        const [added] = await tx
          .select({ id: sales.id })
          .from(sales)
          .where(eq(sales.clientUuid, uid(`${key}:sale`)));
        if (added) {
          report.alreadyThere.shifts++;
          continue;
        }
      }
      const taken = await tx
        .select({ id: shifts.id, baId: shifts.baId, outletId: shifts.outletId })
        .from(shifts)
        .where(
          and(
            eq(shifts.businessDate, plan.businessDate),
            sql`(${shifts.baId} = ${baId} or ${shifts.outletId} = ${outletId})`,
          ),
        );
      const own = taken.find((s) => s.baId === baId && s.outletId === outletId);
      if (input.lateEntry && own && taken.length === 1 && fileUnits > 0) {
        // voided sales count too: a voided day was looked at by a person, do not fill it again
        const recorded = await tx
          .select({ id: sales.id, voidedAt: sales.voidedAt, qty: saleItems.qty })
          .from(sales)
          .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
          .where(eq(sales.shiftId, own.id));
        if (recorded.length > 0) {
          const appUnits = recorded.reduce((n, r) => n + (r.voidedAt ? 0 : r.qty), 0);
          report.untouched.push({ ...day, appUnits, fileUnits });
          continue;
        }
        report.attached.push({ ...day, units: fileUnits });
        report.created.sales++;
        report.created.saleItems += plan.sold.length;
        if (!write) continue;
        const saleId = await insertSale(tx, plan, {
          key,
          shiftId: own.id,
          baId,
          outletId,
          importerId,
          lookups,
        });
        await writeAudit(tx, context, {
          action: 'history.import',
          entityType: 'sale',
          entityId: saleId,
          after: {
            batchId: input.batchId,
            source: 'sales-report',
            file: input.files.da,
            row: plan.sourceRow,
            units: fileUnits,
            shiftId: own.id,
          },
          reason,
        });
        continue;
      }
      if (taken.length > 0) {
        report.blocked.push({
          sourceRow: plan.sourceRow,
          reason: input.lateEntry
            ? `${plan.businessDate}, ${plan.baUsername}, ${plan.outletName}: hari itu DA atau toko ini sudah punya hari kerja lain`
            : 'Hari itu sudah dipegang shift lain untuk DA atau toko yang sama',
        });
        continue;
      }
      const units = plan.sold.reduce((n, l) => n + l.qty, 0);
      const c = report.created;
      c.shifts++;
      c.stockCounts += plan.opening.length + plan.closing.length;
      if (units > 0) {
        c.sales++;
        c.saleItems += plan.sold.length;
      }
      if (plan.traffic) c.trafficReports++;
      if (!write) continue;

      const shiftId = newId();
      await tx.insert(shifts).values({
        id: shiftId,
        baId,
        outletId,
        businessDate: plan.businessDate,
        openedAt: plan.openedAt,
        closedAt: plan.closedAt,
        status: 'CLOSED',
        workShift: plan.workShift,
        clientUuid,
        isDummy: false,
        createdAt: plan.openedAt,
      });
      const countRows = [
        ...plan.opening.map((l) => ({ kind: 'BUKA', ...l })),
        ...plan.closing.map((l) => ({ kind: 'TUTUP', ...l })),
      ];
      if (countRows.length > 0) {
        await tx.insert(stockCounts).values(
          countRows.map((l) => ({
            shiftId,
            kind: l.kind,
            productId: idOf(lookups.products, l.sku),
            qty: l.qty,
            updatedAt: plan.closedAt,
          })),
        );
      }
      if (units > 0) {
        await insertSale(tx, plan, { key, shiftId, baId, outletId, importerId, lookups });
      }
      if (plan.traffic) {
        await tx.insert(trafficReports).values({
          id: newId(),
          clientUuid: uid(`${key}:traffic`),
          shiftId,
          revision: 1,
          baId,
          outletId,
          businessDate: plan.businessDate,
          visitors: plan.traffic.visitors,
          approached: plan.traffic.approached,
          browsing: plan.traffic.browsing,
          storeUriageTransactions: null,
          note: plan.traffic.note,
          stockOutNote: plan.stockOutNote,
          competitorActivity: plan.competitorActivity,
          competitorTags: plan.competitorTags,
          capturedAt: plan.submittedAt,
          recordedAt: plan.submittedAt,
          recordedBy: importerId,
          late: plan.late,
          isDummy: false,
        });
      }
      await writeAudit(tx, context, {
        action: 'history.import',
        entityType: 'shift',
        entityId: shiftId,
        after: {
          batchId: input.batchId,
          source: 'dermo-advisor',
          file: input.files.da,
          row: plan.sourceRow,
          units,
          openingDerived: plan.opening.length > 0,
          trafficReport: plan.traffic !== null,
          flags: plan.flags,
        },
        reason,
      });
    }

    // ---- days off
    for (const off of input.da.offDays) {
      const baId = idOf(lookups.users, off.baUsername);
      const [there] = await tx
        .select({ id: nonWorkingDays.id })
        .from(nonWorkingDays)
        .where(
          and(eq(nonWorkingDays.baId, baId), eq(nonWorkingDays.businessDate, off.businessDate)),
        );
      if (there) {
        report.alreadyThere.nonWorkingDays++;
        continue;
      }
      report.created.nonWorkingDays++;
      if (!write) continue;
      const id = newId();
      await tx.insert(nonWorkingDays).values({
        id,
        baId,
        businessDate: off.businessDate,
        reason: off.reason,
        createdBy: importerId,
        isDummy: false,
      });
      await writeAudit(tx, context, {
        action: 'history.import',
        entityType: 'non_working_day',
        entityId: id,
        after: { batchId: input.batchId, file: input.files.da, row: off.sourceRow },
        reason,
      });
    }

    // ---- supervisor visits
    const [tierRow] = await tx
      .select({ id: storeVariables.id })
      .from(storeVariables)
      .where(eq(storeVariables.key, HISTORY_TIER_VARIABLE.key));
    let tierVariableId: string | null = tierRow?.id ?? null;
    const newestTier = new Map<string, { at: Date; tier: string }>();
    for (const plan of input.spv.visits) {
      const outletId = idOf(lookups.outlets, plan.outletName);
      const key = `history:spv:${plan.capturedAt.toISOString()}:${plan.outletName}`;
      const issues = validateScorecard(fields, plan.answers).filter(
        (i) => !(i.message === 'required' && i.path.startsWith('foto_')),
      );
      if (issues.length > 0) {
        report.scorecardIssues.push({
          sourceRow: plan.sourceRow,
          issues: issues.map((i) => `${i.path}: ${i.message}`),
        });
      }
      const score = scoreScorecard(fields, plan.answers);
      const [cardThere] = await tx
        .select({ id: scorecards.id })
        .from(scorecards)
        .where(eq(scorecards.clientUuid, uid(`${key}:scorecard`)));
      if (cardThere) {
        report.alreadyThere.scorecards++;
      } else {
        report.created.scorecards++;
        if (write) {
          const id = newId();
          await tx.insert(scorecards).values({
            id,
            clientUuid: uid(`${key}:scorecard`),
            outletId,
            businessDate: plan.businessDate,
            visitedBy: spvId,
            answers: plan.answers,
            fieldsSnapshot: fields,
            yesCount: score.yes,
            yesTotal: score.total,
            photoCount: 0,
            capturedAt: plan.capturedAt,
            recordedAt: plan.capturedAt,
            late: false,
            isDummy: false,
          });
          await writeAudit(tx, context, {
            action: 'history.import',
            entityType: 'scorecard',
            entityId: id,
            after: {
              batchId: input.batchId,
              source: 'spv',
              file: input.files.spv,
              row: plan.sourceRow,
              yes: score.yes,
              total: score.total,
              photosAsLinks: true,
              flags: plan.flags,
            },
            reason,
          });
        }
      }

      if (plan.stock.length > 0) {
        const [visitThere] = await tx
          .select({ id: stockVisits.id })
          .from(stockVisits)
          .where(eq(stockVisits.clientUuid, uid(`${key}:visit`)));
        if (visitThere) {
          report.alreadyThere.stockVisits++;
        } else {
          report.created.stockVisits++;
          if (write) {
            const id = newId();
            const lowCount = plan.stock.filter((l) =>
              isLowStock(l.qty, settings.low_stock_units),
            ).length;
            await tx.insert(stockVisits).values({
              id,
              clientUuid: uid(`${key}:visit`),
              outletId,
              businessDate: plan.businessDate,
              visitedBy: spvId,
              restockAdvised: false,
              note: 'Data history sebelum peluncuran',
              itemCount: plan.stock.length,
              lowCount,
              lowLevel: settings.low_stock_units,
              capturedAt: plan.capturedAt,
              recordedAt: plan.capturedAt,
              late: false,
              isDummy: false,
            });
            await tx.insert(stockVisitItems).values(
              plan.stock.map((l) => ({
                visitId: id,
                productId: idOf(lookups.products, l.sku),
                qty: l.qty,
              })),
            );
            await writeAudit(tx, context, {
              action: 'history.import',
              entityType: 'stock_visit',
              entityId: id,
              after: {
                batchId: input.batchId,
                source: 'spv',
                file: input.files.spv,
                row: plan.sourceRow,
                items: plan.stock.length,
              },
              reason,
            });
          }
        }
      }

      if (plan.tier) {
        const seen = newestTier.get(outletId);
        if (!seen || plan.capturedAt > seen.at) {
          newestTier.set(outletId, { at: plan.capturedAt, tier: plan.tier });
        }
      }
    }

    // ---- store tier: one value per store, only where none is set yet
    for (const [outletId, { at, tier }] of newestTier) {
      if (write) tierVariableId ??= await ensureTierVariable(tx, input.now);
      const existing = tierVariableId
        ? await tx
            .select({ id: storeVariableValues.id })
            .from(storeVariableValues)
            .where(
              and(
                eq(storeVariableValues.outletId, outletId),
                eq(storeVariableValues.variableId, tierVariableId),
              ),
            )
        : [];
      if (existing.length > 0) continue;
      report.created.tierValues++;
      if (!write || !tierVariableId) continue;
      await tx.insert(storeVariableValues).values({
        id: newId(),
        outletId,
        variableId: tierVariableId,
        value: tier,
        setBy: spvId,
        setAt: at,
      });
    }

    if (write) {
      await writeAudit(tx, context, {
        action: 'history.import_summary',
        entityType: 'system',
        after: {
          batchId: input.batchId,
          files: input.files,
          created: report.created,
          alreadyThere: report.alreadyThere,
          blocked: report.blocked.length,
          attached: report.attached.length,
          untouched: report.untouched.length,
        },
        reason,
      });
    }
  };

  if (!apply) {
    // the same walk without writing: reads only, so it runs in a read only transaction
    await db.transaction(async (tx) => {
      await tx.execute(sql`set transaction read only`);
      await body(tx, false);
    });
    return report;
  }
  await db.transaction((tx) => body(tx, true));
  report.applied = true;
  return report;
}

/**
 * After the import: computes the alerts of the imported days once and closes every alert that
 * belongs to history (a work day before the go live date, and the November outlier flags), so
 * nobody is told about something that happened before the launch. Run it with the app stopped,
 * so that the notification job cannot see a new alert in the few seconds in between.
 */
export async function settleHistoryAnomalies(
  db: Db,
  input: { from: string; goLive: string; batchId: string; actorUserId: string | null; now: Date },
): Promise<{ checked: number; flagged: number; ignored: number }> {
  const last = addDays(parseBusinessDate(input.goLive), -1);
  const result = await recomputeRange(db, parseBusinessDate(input.from), last, input.now);
  const month = input.goLive.slice(0, 7);
  const ignored = await db.transaction(async (tx) => {
    const rows = await tx
      .update(anomalyFlags)
      .set({
        status: 'ABAIKAN',
        detail: sql`${anomalyFlags.detail} || '{"source":"history","note":"Data history, bukan temuan lapangan"}'::jsonb`,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(anomalyFlags.status, 'BARU'),
          sql`(${anomalyFlags.businessDate} < ${input.goLive} or ${anomalyFlags.dedupeKey} like ${`BA_OUTLIER:%:${month}`})`,
        ),
      )
      .returning({ id: anomalyFlags.id });
    await writeAudit(
      tx,
      { requestId: `history:${input.batchId}`, ip: null, actorUserId: input.actorUserId },
      {
        action: 'history.anomalies_ignored',
        entityType: 'system',
        after: { batchId: input.batchId, ignored: rows.length, goLive: input.goLive },
        reason: 'Data history, bukan temuan lapangan',
      },
    );
    return rows.length;
  });
  return { checked: result.shifts, flagged: result.flags, ignored };
}
