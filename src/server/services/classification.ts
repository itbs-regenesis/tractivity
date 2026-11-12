import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  BUILTIN_VARIABLES,
  type Classification,
  type ClassRule,
  type ConditionOp,
  classifyStore,
  coerceVariableValue,
  DEFAULT_CLASSES,
  type StoreClass,
  type StoreVariableDef,
  type VariableValues,
  validateRule,
  variableKeyFromLabel,
} from '@/domain/classification';
import { addDays, businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import type {
  ClassificationConfigDto,
  ClassificationExplainDto,
  ClassificationResultDto,
  ClassRuleBody,
  StoreClassBody,
  StoreClassDto,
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
  storeClassRules,
  storeVariables,
  storeVariableValues,
  trafficReports,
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
  return db.transaction(async (tx) => {
    await ensureClassificationDefaults(tx);
    const key = input.key ?? (await freeVariableKey(tx, variableKeyFromLabel(input.label)));
    const [before] = await tx.select().from(storeVariables).where(eq(storeVariables.key, key));
    if (!before && input.key) throw new AppError('NOT_FOUND');
    if (before && before.kind !== input.kind) bad('kind', 'cannot_change');
    const values = {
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

  // measured: visitors per day from the BA's Data Traffic (newest revision of each day)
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

/** Every active store with its class, worked out now from the rules (D127). */
export async function classifyStores(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined } = {},
): Promise<ClassificationResultDto> {
  const config = await getClassificationConfig(db);
  const rows = await db
    .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(
      and(
        eq(outlets.isActive, true),
        options.regionId ? eq(outlets.regionId, options.regionId) : undefined,
      ),
    )
    .orderBy(asc(regions.name), asc(outlets.name));
  const values = await computeStoreValues(
    db,
    config.variables,
    rows.map((r) => r.id),
    now,
  );
  const classes = toStoreClass(config.classes);
  const counts: Record<string, number> = {};
  const stores = rows.map((row) => {
    const v = values.get(row.id) ?? {};
    const result = classifyStore(classes, v);
    const code = result.classCode;
    counts[code ?? '-'] = (counts[code ?? '-'] ?? 0) + 1;
    return {
      outletId: row.id,
      outletName: row.name,
      regionName: row.regionName,
      classCode: code,
      ruleName: result.ruleName,
      values: v,
    };
  });
  return { generatedAt: now.toISOString(), stores, counts };
}

/** One store's class with the reason: every rule, every condition, what the store has. */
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
  const result: Classification = classifyStore(toStoreClass(config.classes), values);
  return {
    outletId,
    outletName: outlet.name,
    classCode: result.classCode,
    ruleName: result.ruleName,
    values,
    trace: result.trace.map((t) => ({
      classCode: t.classCode,
      rules: t.rules.map((r) => ({
        ruleId: r.ruleId,
        ruleName: r.ruleName,
        matched: r.matched,
        conditions: r.conditions.map((c) => ({
          variable: c.condition.variable,
          op: c.condition.op,
          expected: c.condition.value,
          actual: c.actual,
          result: c.result,
        })),
      })),
    })),
  };
}
