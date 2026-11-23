import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  BUILTIN_VARIABLES,
  type Classification,
  type ClassRule,
  type ConditionOp,
  classifyStore,
  coerceVariableValue,
  DEFAULT_CLASSES,
  OUTLET_ATTRIBUTE_VARIABLES,
  type StoreClass,
  type StoreVariableDef,
  type VariableValues,
  validateRule,
  variableKeyFromLabel,
} from '@/domain/classification';
import {
  describeRule,
  explainSentence,
  plainValue,
  plainValues,
  type VariableLabels,
  whyNotMatched,
} from '@/domain/classification-text';
import { addDays, businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import type {
  ClassificationConfigDto,
  ClassificationExplainDto,
  ClassificationResultDto,
  ClassRuleBody,
  ManualListDto,
  MatrixDto,
  PreviewBody,
  PreviewDto,
  StoreClassBody,
  StoreClassDto,
  StoreClassificationDto,
  StoreVariableBody,
  StoreVariableDto,
} from '@/lib/api-schemas-store';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  outlets,
  regions,
  saleItems,
  sales,
  scorecards,
  storeClasses,
  storeClassOverrides,
  storeClassRules,
  storeVariables,
  storeVariableValues,
  trafficReports,
  users,
} from '../db/schema';
import type { Actor } from './users';

type VariableRow = typeof storeVariables.$inferSelect;
const toVariable = (row: VariableRow): StoreVariableDto => ({
  key: row.key,
  label: row.label,
  kind: row.kind as StoreVariableDto['kind'],
  unit: row.unit,
  choices: row.choices,
  source: row.source as StoreVariableDto['source'],
  sourceConfig: row.sourceConfig,
  isActive: row.isActive,
});

/** The classes S, A, B, C and the variables the system can measure exist from the first use (D127). */
export async function ensureClassificationDefaults(db: Db | Tx): Promise<void> {
  const [anyVariable] = await db.select({ id: storeVariables.id }).from(storeVariables).limit(1);
  if (!anyVariable) {
    await db
      .insert(storeVariables)
      .values(
        BUILTIN_VARIABLES.map((variable, index) => ({
          id: newId(),
          key: variable.key,
          label: variable.label,
          kind: variable.kind,
          unit: variable.unit,
          choices: variable.choices,
          source: variable.source,
          sourceConfig: variable.sourceConfig,
          sortOrder: (index + 1) * 10,
          isActive: variable.isActive,
        })),
      )
      .onConflictDoNothing();
  }
  // the variables read from the master data exist on every installation (R6), also on one that
  // already had its own variables before they were invented
  const known = new Set(
    (await db.select({ key: storeVariables.key }).from(storeVariables)).map((r) => r.key),
  );
  const missing = OUTLET_ATTRIBUTE_VARIABLES.filter((variable) => !known.has(variable.key));
  if (missing.length > 0) {
    const [last] = await db
      .select({ order: storeVariables.sortOrder })
      .from(storeVariables)
      .orderBy(desc(storeVariables.sortOrder))
      .limit(1);
    await db
      .insert(storeVariables)
      .values(
        missing.map((variable, index) => ({
          id: newId(),
          key: variable.key,
          label: variable.label,
          kind: variable.kind,
          unit: variable.unit,
          choices: variable.choices,
          source: variable.source,
          sourceConfig: variable.sourceConfig,
          sortOrder: (last?.order ?? 0) + (index + 1) * 10,
          isActive: variable.isActive,
        })),
      )
      .onConflictDoNothing();
  }
  const [anyClass] = await db.select({ id: storeClasses.id }).from(storeClasses).limit(1);
  if (!anyClass) {
    await db
      .insert(storeClasses)
      .values(DEFAULT_CLASSES.map((c) => ({ id: newId(), ...c })))
      .onConflictDoNothing();
  }
}

export async function getClassificationConfig(db: Db | Tx): Promise<ClassificationConfigDto> {
  await ensureClassificationDefaults(db);
  const [variableRows, classRows, ruleRows] = await Promise.all([
    db
      .select()
      .from(storeVariables)
      .orderBy(asc(storeVariables.sortOrder), asc(storeVariables.key)),
    db.select().from(storeClasses).orderBy(desc(storeClasses.rank)),
    db.select().from(storeClassRules).orderBy(asc(storeClassRules.createdAt)),
  ]);
  const classes: StoreClassDto[] = classRows.map((row) => ({
    id: row.id,
    code: row.code,
    label: row.label,
    rank: row.rank,
    isDefault: row.isDefault,
    isActive: row.isActive,
    rules: ruleRows
      .filter((rule) => rule.classId === row.id)
      .map((rule) => ({
        id: rule.id,
        name: rule.name,
        match: rule.match as 'ALL' | 'ANY',
        conditions: rule.conditions.map((c) => ({ ...c, op: c.op as ConditionOp })),
        isActive: rule.isActive,
      })),
  }));
  return { variables: variableRows.map(toVariable), classes };
}

const asDef = (variable: StoreVariableDto): StoreVariableDef => ({
  ...variable,
  sourceConfig: variable.sourceConfig,
});

// ---- variables

/** Adds a variable or changes one. A variable is never deleted: it is switched off. */
export async function saveStoreVariable(
  db: Db,
  context: RequestContext,
  input: StoreVariableBody,
  now: Date,
): Promise<StoreVariableDto> {
  const bad = (path: string, message: string) => {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
  };
  if (input.source === 'SCORECARD_FIELD' && !input.sourceConfig.fieldKey) {
    bad('sourceConfig.fieldKey', 'required');
  }
  if (input.source !== 'MANUAL' && input.source !== 'SCORECARD_FIELD' && input.kind !== 'NUMBER') {
    bad('kind', 'must_be_number');
  }
  if (input.kind === 'CHOICE' && input.choices.length < 2) bad('choices', 'too_few');
  if (input.source === 'OUTLET_ATTRIBUTE') {
    // these four are made by the system and read from the master data: only switching on or off
    const builtin = OUTLET_ATTRIBUTE_VARIABLES.find((v) => v.key === input.key);
    if (!builtin) bad('source', 'read_only');
  }
  return db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    const key = input.key ?? (await freeVariableKey(tx, variableKeyFromLabel(input.label)));
    const [before] = await tx.select().from(storeVariables).where(eq(storeVariables.key, key));
    if (!before && input.key) throw new AppError('NOT_FOUND');
    if (before && before.kind !== input.kind) bad('kind', 'cannot_change');
    // a variable read from the master data keeps its name, kind and source: only on or off changes
    const values =
      before?.source === 'OUTLET_ATTRIBUTE'
        ? {
            label: before.label,
            kind: before.kind,
            unit: before.unit,
            choices: before.choices,
            source: before.source,
            sourceConfig: before.sourceConfig,
            isActive: input.isActive,
            updatedAt: now,
          }
        : {
            label: input.label,
            kind: input.kind,
            unit: input.unit || null,
            choices: input.kind === 'CHOICE' ? input.choices : [],
            source: input.source,
            sourceConfig: input.sourceConfig,
            isActive: input.isActive,
            updatedAt: now,
          };
    if (before) {
      await tx.update(storeVariables).set(values).where(eq(storeVariables.id, before.id));
    } else {
      const [last] = await tx
        .select({ order: storeVariables.sortOrder })
        .from(storeVariables)
        .orderBy(desc(storeVariables.sortOrder))
        .limit(1);
      await tx
        .insert(storeVariables)
        .values({ id: newId(), key, sortOrder: (last?.order ?? 0) + 10, ...values });
    }
    await writeAudit(tx, context, {
      action: before ? 'store_variable.updated' : 'store_variable.created',
      entityType: 'store_variable',
      entityId: key,
      before: before ? toVariable(before) : null,
      after: { key, ...values },
    });
    const [after] = await tx.select().from(storeVariables).where(eq(storeVariables.key, key));
    return toVariable(after as VariableRow);
  });
}

async function freeVariableKey(tx: Tx, base: string): Promise<string> {
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base.slice(0, 36)}_${n + 1}`;
    const [taken] = await tx
      .select({ id: storeVariables.id })
      .from(storeVariables)
      .where(eq(storeVariables.key, candidate));
    if (!taken) return candidate;
  }
  return `${base.slice(0, 30)}_${newId().slice(-8)}`;
}

/** Types in the value of a MANUAL variable for one store. */
export async function setStoreVariableValue(
  db: Db,
  context: RequestContext,
  actor: Actor,
  outletId: string,
  key: string,
  raw: unknown,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    const [variable] = await tx.select().from(storeVariables).where(eq(storeVariables.key, key));
    if (!variable) throw new AppError('NOT_FOUND');
    if (variable.source !== 'MANUAL' || !variable.isActive) {
      throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'key', message: 'not_manual' }] });
    }
    const [outlet] = await tx
      .select({ id: outlets.id })
      .from(outlets)
      .where(eq(outlets.id, outletId));
    if (!outlet) throw new AppError('NOT_FOUND');
    const value = coerceVariableValue(
      { kind: variable.kind as StoreVariableDto['kind'], choices: variable.choices },
      raw,
    );
    if (value === undefined) {
      throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'value', message: 'invalid' }] });
    }
    await tx.insert(storeVariableValues).values({
      id: newId(),
      outletId,
      variableId: variable.id,
      value,
      setBy: actor.id,
      setAt: now,
    });
    await writeAudit(tx, context, {
      action: 'store_variable.value_set',
      entityType: 'outlet',
      entityId: outletId,
      after: { variable: key, value },
    });
  });
}

// ---- classes and rules

export async function saveStoreClass(
  db: Db,
  context: RequestContext,
  input: StoreClassBody,
  now: Date,
): Promise<StoreClassDto> {
  const code = input.code.toUpperCase();
  await db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    const [before] = await tx
      .select()
      .from(storeClasses)
      .where(sql`upper(${storeClasses.code}) = ${code}`);
    if (input.isDefault && input.isActive) {
      // there is one default class: taking it from another switches that one off as default
      await tx
        .update(storeClasses)
        .set({ isDefault: false, updatedAt: now })
        .where(and(eq(storeClasses.isDefault, true)));
    }
    const values = {
      label: input.label,
      rank: input.rank,
      isDefault: input.isDefault && input.isActive,
      isActive: input.isActive,
      updatedAt: now,
    };
    if (before) {
      await tx.update(storeClasses).set(values).where(eq(storeClasses.id, before.id));
    } else {
      await tx.insert(storeClasses).values({ id: newId(), code, ...values });
    }
    await writeAudit(tx, context, {
      action: before ? 'store_class.updated' : 'store_class.created',
      entityType: 'store_class',
      entityId: code,
      before: before ?? null,
      after: { code, ...values },
    });
  });
  const config = await getClassificationConfig(db);
  return config.classes.find((c) => c.code.toUpperCase() === code) as StoreClassDto;
}

/** Adds a rule to a class, or changes it. The rule is checked against the variables first. */
export async function saveClassRule(
  db: Db,
  context: RequestContext,
  classCode: string,
  ruleId: string | null,
  input: ClassRuleBody,
  now: Date,
): Promise<StoreClassDto> {
  const config = await getClassificationConfig(db);
  const storeClass = config.classes.find((c) => c.code.toUpperCase() === classCode.toUpperCase());
  if (!storeClass) throw new AppError('NOT_FOUND');
  const issues = validateRule(input, config.variables.map(asDef));
  if (issues.length > 0) throw new AppError('VALIDATION_FAILED', { fields: issues });
  await db.transaction(async (tx) => {
    if (ruleId) {
      const [before] = await tx
        .select()
        .from(storeClassRules)
        .where(and(eq(storeClassRules.id, ruleId), eq(storeClassRules.classId, storeClass.id)));
      if (!before) throw new AppError('NOT_FOUND');
      await tx
        .update(storeClassRules)
        .set({
          name: input.name,
          match: input.match,
          conditions: input.conditions,
          isActive: input.isActive,
          updatedAt: now,
        })
        .where(eq(storeClassRules.id, ruleId));
      await writeAudit(tx, context, {
        action: 'store_class_rule.updated',
        entityType: 'store_class_rule',
        entityId: ruleId,
        before: {
          name: before.name,
          match: before.match,
          conditions: before.conditions,
          isActive: before.isActive,
        },
        after: input,
      });
    } else {
      const id = newId();
      await tx.insert(storeClassRules).values({
        id,
        classId: storeClass.id,
        name: input.name,
        match: input.match,
        conditions: input.conditions,
        isActive: input.isActive,
      });
      await writeAudit(tx, context, {
        action: 'store_class_rule.created',
        entityType: 'store_class_rule',
        entityId: id,
        after: { classCode: storeClass.code, ...input },
      });
    }
  });
  const fresh = await getClassificationConfig(db);
  return fresh.classes.find((c) => c.id === storeClass.id) as StoreClassDto;
}

// ---- measuring the stores

/** The values of every variable for the given stores (all active stores when none are given). */
export async function computeStoreValues(
  db: Db | Tx,
  variables: readonly StoreVariableDto[],
  outletIds: readonly string[],
  now: Date,
): Promise<Map<string, VariableValues>> {
  const result = new Map<string, VariableValues>(outletIds.map((id) => [id, {}]));
  if (outletIds.length === 0) return result;
  const today = businessDateOf(now);
  const active = variables.filter((v) => v.isActive);

  // typed in by hand: the newest row of each variable and store wins
  const manual = active.filter((v) => v.source === 'MANUAL');
  if (manual.length > 0) {
    const rows = await db
      .select({
        outletId: storeVariableValues.outletId,
        key: storeVariables.key,
        value: storeVariableValues.value,
      })
      .from(storeVariableValues)
      .innerJoin(storeVariables, eq(storeVariables.id, storeVariableValues.variableId))
      .where(inArray(storeVariableValues.outletId, [...outletIds]))
      .orderBy(desc(storeVariableValues.setAt), desc(storeVariableValues.id));
    const seen = new Set<string>();
    for (const row of rows) {
      const mark = `${row.outletId}:${row.key}`;
      if (seen.has(mark)) continue;
      seen.add(mark);
      if (manual.some((v) => v.key === row.key)) {
        const target = result.get(row.outletId);
        if (target) target[row.key] = row.value ?? null;
      }
    }
  }

  // measured: visitors per day from the DA's Data Traffic (newest revision of each day)
  for (const variable of active.filter((v) => v.source === 'TRAFFIC_VISITORS_AVG')) {
    const from = addDays(today, -(variable.sourceConfig.days ?? 30));
    const rows = await db
      .select({
        outletId: trafficReports.outletId,
        shiftId: trafficReports.shiftId,
        revision: trafficReports.revision,
        visitors: trafficReports.visitors,
      })
      .from(trafficReports)
      .where(
        and(
          inArray(trafficReports.outletId, [...outletIds]),
          gte(trafficReports.businessDate, from),
        ),
      );
    const newest = new Map<string, { outletId: string; revision: number; visitors: number }>();
    for (const row of rows) {
      const kept = newest.get(row.shiftId);
      if (!kept || row.revision > kept.revision) newest.set(row.shiftId, row);
    }
    const sums = new Map<string, { total: number; days: number }>();
    for (const row of newest.values()) {
      const sum = sums.get(row.outletId) ?? { total: 0, days: 0 };
      sum.total += row.visitors;
      sum.days += 1;
      sums.set(row.outletId, sum);
    }
    for (const [outletId, sum] of sums) {
      const target = result.get(outletId);
      if (target) target[variable.key] = Math.round((sum.total / sum.days) * 10) / 10;
    }
  }

  // measured: units sold per work day
  for (const variable of active.filter((v) => v.source === 'UNITS_PER_DAY_AVG')) {
    const from = addDays(today, -(variable.sourceConfig.days ?? 30));
    const rows = await db
      .select({
        outletId: sales.outletId,
        units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
        days: sql<number>`count(distinct ${sales.businessDate})::int`,
      })
      .from(sales)
      .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
      .where(
        and(
          inArray(sales.outletId, [...outletIds]),
          gte(sales.businessDate, from),
          isNull(sales.voidedAt),
        ),
      )
      .groupBy(sales.outletId);
    for (const row of rows) {
      const target = result.get(row.outletId);
      if (target && row.days > 0)
        target[variable.key] = Math.round((row.units / row.days) * 10) / 10;
    }
  }

  // measured from the newest scorecard of each store
  const wantsCard = active.filter(
    (v) => v.source === 'SCORECARD_SCORE' || v.source === 'SCORECARD_FIELD',
  );
  if (wantsCard.length > 0) {
    const cards = await db
      .select({
        outletId: scorecards.outletId,
        yes: scorecards.yesCount,
        total: scorecards.yesTotal,
        answers: scorecards.answers,
      })
      .from(scorecards)
      .where(inArray(scorecards.outletId, [...outletIds]))
      .orderBy(desc(scorecards.recordedAt), desc(scorecards.id));
    const seen = new Set<string>();
    for (const card of cards) {
      if (seen.has(card.outletId)) continue;
      seen.add(card.outletId);
      const target = result.get(card.outletId);
      if (!target) continue;
      for (const variable of wantsCard) {
        if (variable.source === 'SCORECARD_SCORE') {
          if (card.total > 0)
            target[variable.key] = Math.round((card.yes / card.total) * 1000) / 10;
        } else {
          const answer = card.answers[variable.sourceConfig.fieldKey ?? ''];
          if (typeof answer === 'number' || typeof answer === 'string')
            target[variable.key] = answer;
        }
      }
    }
  }
  // read from the store master data: always current, never typed (R6)
  const wantsAttribute = active.filter((v) => v.source === 'OUTLET_ATTRIBUTE');
  if (wantsAttribute.length > 0) {
    const rows = await db
      .select({
        id: outlets.id,
        name: outlets.name,
        guardianName: outlets.guardianName,
        city: outlets.city,
        region: regions.name,
      })
      .from(outlets)
      .innerJoin(regions, eq(regions.id, outlets.regionId))
      .where(inArray(outlets.id, [...outletIds]));
    for (const row of rows) {
      const target = result.get(row.id);
      if (!target) continue;
      for (const variable of wantsAttribute) {
        const attribute = variable.sourceConfig.attribute;
        if (attribute === 'name') target[variable.key] = row.name;
        else if (attribute === 'guardian_name') target[variable.key] = row.guardianName;
        else if (attribute === 'city') target[variable.key] = row.city;
        else if (attribute === 'region') target[variable.key] = row.region;
      }
    }
  }
  return result;
}

const toStoreClass = (classes: ClassificationConfigDto['classes']): StoreClass[] =>
  classes.map((c) => ({
    code: c.code,
    label: c.label,
    rank: c.rank,
    isDefault: c.isDefault,
    isActive: c.isActive,
    rules: c.rules.map(
      (r): ClassRule => ({
        id: r.id,
        name: r.name,
        match: r.match,
        conditions: r.conditions,
        isActive: r.isActive,
      }),
    ),
  }));

type OverrideRow = {
  outletId: string;
  classCode: string;
  note: string | null;
  setByName: string;
  setAt: Date;
};

/** The open manual class of each store (R6): the newest row that has not been cleared. */
async function loadOverrides(db: Db | Tx): Promise<Map<string, OverrideRow>> {
  const rows = await db
    .select({
      outletId: storeClassOverrides.outletId,
      classCode: storeClasses.code,
      note: storeClassOverrides.note,
      setByName: users.fullName,
      setAt: storeClassOverrides.setAt,
    })
    .from(storeClassOverrides)
    .innerJoin(storeClasses, eq(storeClasses.id, storeClassOverrides.classId))
    .innerJoin(users, eq(users.id, storeClassOverrides.setBy))
    .where(isNull(storeClassOverrides.clearedAt));
  return new Map(rows.map((row) => [row.outletId, row]));
}

const toManual = (row: OverrideRow | undefined): StoreClassificationDto['manual'] =>
  row
    ? {
        classCode: row.classCode,
        note: row.note,
        setByName: row.setByName,
        setAt: row.setAt.toISOString(),
      }
    : null;

/** The label and unit of a variable by key, for the sentences. A key nobody knows is shown as it is. */
const labelsOf =
  (variables: readonly StoreVariableDto[]): VariableLabels =>
  (key) => {
    const found = variables.find((v) => v.key === key);
    return { label: found?.label ?? key, unit: found?.unit ?? null };
  };

type StoreRow = {
  id: string;
  name: string;
  guardianName: string;
  city: string;
  regionName: string;
};

async function activeStores(db: Db | Tx, regionId?: string): Promise<StoreRow[]> {
  return db
    .select({
      id: outlets.id,
      name: outlets.name,
      guardianName: outlets.guardianName,
      city: outlets.city,
      regionName: regions.name,
    })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(eq(outlets.isActive, true), regionId ? eq(outlets.regionId, regionId) : undefined))
    .orderBy(asc(regions.name), asc(outlets.name));
}

/**
 * Every active store with its class, worked out now from the rules (D127). A class a person set by
 * hand (R6) overrides the computed class everywhere: `classCode` is the class in force and
 * `computedClassCode` what the rules say, so a screen can show both.
 */
export async function classifyStores(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined } = {},
): Promise<ClassificationResultDto> {
  const config = await getClassificationConfig(db);
  const rows = await activeStores(db, options.regionId);
  const values = await computeStoreValues(
    db,
    config.variables,
    rows.map((r) => r.id),
    now,
  );
  const overrides = await loadOverrides(db);
  const classes = toStoreClass(config.classes);
  const counts: Record<string, number> = {};
  const stores = rows.map((row) => {
    const v = values.get(row.id) ?? {};
    const result = classifyStore(classes, v);
    const manual = overrides.get(row.id);
    const code = manual?.classCode ?? result.classCode;
    counts[code ?? '-'] = (counts[code ?? '-'] ?? 0) + 1;
    return {
      outletId: row.id,
      outletName: row.name,
      guardianName: row.guardianName,
      city: row.city,
      regionName: row.regionName,
      classCode: code,
      computedClassCode: result.classCode,
      manual: toManual(manual),
      ruleName: manual ? null : result.ruleName,
      values: plainValues(v),
    };
  });
  return { generatedAt: now.toISOString(), stores, counts };
}

/** One store's class with the reason: a sentence, then every rule, every condition, what the store has. */
export async function explainStore(
  db: Db,
  now: Date,
  outletId: string,
): Promise<ClassificationExplainDto> {
  const config = await getClassificationConfig(db);
  const [outlet] = await db
    .select({ id: outlets.id, name: outlets.name })
    .from(outlets)
    .where(eq(outlets.id, outletId));
  if (!outlet) throw new AppError('NOT_FOUND');
  const values =
    (await computeStoreValues(db, config.variables, [outletId], now)).get(outletId) ?? {};
  const classes = toStoreClass(config.classes);
  const result: Classification = classifyStore(classes, values);
  const manual = (await loadOverrides(db)).get(outletId);
  const labels = labelsOf(config.variables);
  const reason = explainSentence({
    result,
    classes,
    labels,
    manual: manual
      ? {
          classCode: manual.classCode,
          by: manual.setByName,
          at: businessDateOf(manual.setAt),
        }
      : null,
  });
  return {
    outletId,
    outletName: outlet.name,
    classCode: manual?.classCode ?? result.classCode,
    computedClassCode: result.classCode,
    manual: toManual(manual),
    ruleName: manual ? null : result.ruleName,
    reason,
    values: plainValues(values),
    trace: result.trace.map((t) => ({
      classCode: t.classCode,
      rules: t.rules.map((r, index) => {
        const rule = classes.find((c) => c.code === t.classCode)?.rules.filter((x) => x.isActive)[
          index
        ];
        return {
          ruleId: r.ruleId,
          ruleName: r.ruleName,
          position: index + 1,
          summary: rule ? describeRule(rule, labels) : '',
          matched: r.matched,
          whyNot: r.matched ? [] : whyNotMatched(r, labels),
          conditions: r.conditions.map((c) => ({
            variable: c.condition.variable,
            label: labels(c.condition.variable).label,
            op: c.condition.op,
            expected: c.condition.value,
            actual: plainValue(c.actual),
            result: c.result,
          })),
        };
      }),
    })),
  };
}

// ---- what a change would do, before it is saved (R6)

/**
 * Applies a proposed change to a copy of the classes and says which stores would change class and
 * how many stores each class would hold. Nothing is written. A class a person set by hand is not
 * affected by rules, so it is left out of the comparison.
 */
export async function previewClassChange(
  db: Db,
  now: Date,
  change: PreviewBody,
): Promise<PreviewDto> {
  const config = await getClassificationConfig(db);
  const issues =
    change.kind === 'rule' ? validateRule(change.rule, config.variables.map(asDef)) : [];
  if (issues.length > 0) throw new AppError('VALIDATION_FAILED', { fields: issues });

  const current = toStoreClass(config.classes);
  let proposed = current.map((c) => ({ ...c, rules: [...c.rules] }));
  if (change.kind === 'rule') {
    const target = proposed.find((c) => c.code.toUpperCase() === change.classCode.toUpperCase());
    if (!target) throw new AppError('NOT_FOUND');
    const rule: ClassRule = {
      id: change.ruleId ?? 'preview',
      name: change.rule.name,
      match: change.rule.match,
      conditions: change.rule.conditions,
      isActive: change.rule.isActive,
    };
    const at = change.ruleId ? target.rules.findIndex((r) => r.id === change.ruleId) : -1;
    if (change.ruleId && at < 0) throw new AppError('NOT_FOUND');
    if (at >= 0) target.rules[at] = rule;
    else target.rules.push(rule);
  } else {
    const code = change.input.code.toUpperCase();
    const isDefault = change.input.isDefault && change.input.isActive;
    proposed = proposed.map((c) => (isDefault && c.isDefault ? { ...c, isDefault: false } : c));
    const at = proposed.findIndex((c) => c.code.toUpperCase() === code);
    const next: StoreClass = {
      code,
      label: change.input.label,
      rank: change.input.rank,
      isDefault,
      isActive: change.input.isActive,
      rules: at >= 0 ? (proposed[at]?.rules ?? []) : [],
    };
    if (at >= 0) proposed[at] = next;
    else proposed.push(next);
  }

  const rows = await activeStores(db);
  const values = await computeStoreValues(
    db,
    config.variables,
    rows.map((r) => r.id),
    now,
  );
  const manual = await loadOverrides(db);
  const before: Record<string, number> = {};
  const after: Record<string, number> = {};
  const moved: PreviewDto['stores'] = [];
  for (const row of rows) {
    if (manual.has(row.id)) continue; // a hand set class does not depend on the rules
    const v = values.get(row.id) ?? {};
    const from = classifyStore(current, v).classCode;
    const to = classifyStore(proposed, v).classCode;
    before[from ?? '-'] = (before[from ?? '-'] ?? 0) + 1;
    after[to ?? '-'] = (after[to ?? '-'] ?? 0) + 1;
    if (from !== to) {
      moved.push({
        outletId: row.id,
        outletName: row.name,
        regionName: row.regionName,
        from,
        to,
      });
    }
  }
  return { total: rows.length - manual.size, changed: moved.length, before, after, stores: moved };
}

// ---- the manual class (R6)

/** The classes a person may choose: the active ones, best first. */
const choosable = (config: ClassificationConfigDto) =>
  config.classes
    .filter((c) => c.isActive)
    .sort((a, b) => b.rank - a.rank)
    .map((c) => ({ code: c.code, label: c.label, isDefault: c.isDefault }));

/** Every store with the class in force, the class the rules give, and who set the manual one. */
export async function listManualClasses(db: Db, now: Date): Promise<ManualListDto> {
  const [result, config] = await Promise.all([
    classifyStores(db, now),
    getClassificationConfig(db),
  ]);
  return { generatedAt: result.generatedAt, classes: choosable(config), stores: result.stores };
}

/**
 * Sets (or, with a null class, clears) the manual class of stores. Allowed for the SPV, the
 * Manager and the Superadmin (enforced at the route); every set and clear is audited with the
 * previous class and the note. Stores that already have exactly this state are left alone.
 */
export async function setManualClasses(
  db: Db,
  context: RequestContext,
  actor: Actor,
  outletIds: readonly string[],
  classCode: string | null,
  note: string | undefined,
  now: Date,
): Promise<{ changed: number; unchanged: number }> {
  return db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    let target: { id: string; code: string; isActive: boolean } | undefined;
    if (classCode !== null) {
      [target] = await tx
        .select({ id: storeClasses.id, code: storeClasses.code, isActive: storeClasses.isActive })
        .from(storeClasses)
        .where(sql`upper(${storeClasses.code}) = ${classCode.toUpperCase()}`);
      if (!target) throw new AppError('NOT_FOUND');
      if (!target.isActive) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'classCode', message: 'class_inactive' }],
        });
      }
    }
    const found = await tx
      .select({ id: outlets.id })
      .from(outlets)
      .where(inArray(outlets.id, [...outletIds]));
    if (found.length !== new Set(outletIds).size) throw new AppError('NOT_FOUND');

    const open = await loadOverrides(tx);
    let changed = 0;
    let unchanged = 0;
    for (const outletId of new Set(outletIds)) {
      const current = open.get(outletId);
      const sameClass = current?.classCode.toUpperCase() === target?.code.toUpperCase();
      const sameNote = (current?.note ?? null) === (note?.trim() || null);
      if ((!current && !target) || (current && target && sameClass && sameNote)) {
        unchanged++;
        continue;
      }
      if (current) {
        await tx
          .update(storeClassOverrides)
          .set({ clearedAt: now, clearedBy: actor.id })
          .where(
            and(eq(storeClassOverrides.outletId, outletId), isNull(storeClassOverrides.clearedAt)),
          );
      }
      if (target) {
        await tx.insert(storeClassOverrides).values({
          id: newId(),
          outletId,
          classId: target.id,
          note: note?.trim() || null,
          setBy: actor.id,
          setAt: now,
        });
      }
      await writeAudit(tx, context, {
        action: target ? 'store_class.manual_set' : 'store_class.manual_cleared',
        entityType: 'outlet',
        entityId: outletId,
        before: current ? { classCode: current.classCode, note: current.note } : null,
        after: target ? { classCode: target.code, note: note?.trim() || null } : null,
      });
      changed++;
    }
    return { changed, unchanged };
  });
}

// ---- the matrix of hand typed values (R6)

/** Stores in rows, hand typed variables in columns, the newest value of each, and what uses each column. */
export async function getValueMatrix(db: Db, now: Date): Promise<MatrixDto> {
  const config = await getClassificationConfig(db);
  const manual = config.variables.filter((v) => v.source === 'MANUAL' && v.isActive);
  const rows = await db
    .select({
      id: outlets.id,
      name: outlets.name,
      regionId: outlets.regionId,
      regionName: regions.name,
    })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(eq(outlets.isActive, true))
    .orderBy(asc(regions.name), asc(outlets.name));
  const values = await computeStoreValues(
    db,
    manual,
    rows.map((r) => r.id),
    now,
  );
  const usedBy = (key: string): string[] =>
    config.classes.flatMap((c) =>
      c.rules
        .filter((r) => r.isActive && r.conditions.some((cond) => cond.variable === key))
        .map((r) => `Kelas ${c.code}: ${r.name}`),
    );
  return {
    variables: manual.map((v) => ({
      key: v.key,
      label: v.label,
      kind: v.kind,
      unit: v.unit,
      choices: v.choices,
      usedBy: usedBy(v.key),
    })),
    stores: rows.map((row) => ({
      outletId: row.id,
      outletName: row.name,
      regionId: row.regionId,
      regionName: row.regionName,
      values: plainValues(values.get(row.id) ?? {}),
    })),
  };
}

/**
 * Writes many hand typed values in one transaction, as the matrix and the paste from a spreadsheet
 * do. A value equal to the newest one is skipped, so pasting the same table twice adds nothing.
 * Every row that is written is audited. One bad row refuses the whole batch.
 */
export async function setStoreVariableValues(
  db: Db,
  context: RequestContext,
  actor: Actor,
  entries: ReadonlyArray<{
    outletId: string;
    key: string;
    value: string | number | boolean | null;
  }>,
  now: Date,
): Promise<{ applied: number; unchanged: number }> {
  return db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    const variables = new Map(
      (await tx.select().from(storeVariables)).map((row) => [row.key, row] as const),
    );
    const outletIds = [...new Set(entries.map((e) => e.outletId))];
    const known = await tx
      .select({ id: outlets.id })
      .from(outlets)
      .where(inArray(outlets.id, outletIds));
    if (known.length !== outletIds.length) throw new AppError('NOT_FOUND');
    const manualDefs = [...variables.values()]
      .filter((v) => v.source === 'MANUAL' && v.isActive)
      .map(toVariable);
    const current = await computeStoreValues(tx, manualDefs, outletIds, now);

    let applied = 0;
    let unchanged = 0;
    for (const [index, entry] of entries.entries()) {
      const variable = variables.get(entry.key);
      if (variable?.source !== 'MANUAL' || !variable.isActive) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: `entries.${index}.key`, message: 'not_manual' }],
        });
      }
      const value = coerceVariableValue(
        { kind: variable.kind as StoreVariableDto['kind'], choices: variable.choices },
        entry.value,
      );
      if (value === undefined) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: `entries.${index}.value`, message: 'invalid' }],
        });
      }
      const row = current.get(entry.outletId) ?? {};
      if ((row[entry.key] ?? null) === value) {
        unchanged++;
        continue;
      }
      await tx.insert(storeVariableValues).values({
        id: newId(),
        outletId: entry.outletId,
        variableId: variable.id,
        value,
        setBy: actor.id,
        setAt: now,
      });
      row[entry.key] = value;
      current.set(entry.outletId, row);
      await writeAudit(tx, context, {
        action: 'store_variable.value_set',
        entityType: 'outlet',
        entityId: entry.outletId,
        after: { variable: entry.key, value },
      });
      applied++;
    }
    return { applied, unchanged };
  });
}
