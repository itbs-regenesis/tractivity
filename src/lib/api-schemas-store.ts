/**
 * API contracts for the store features of Revision 4: the live stock of each store (D126), the
 * scorecard of the supervisor (D126), the classification of stores (D127), the activity feed and the
 * Superadmin's system pages (D125).
 */
import { z } from 'zod';
import {
  CONDITION_OPS,
  OUTLET_ATTRIBUTES,
  STORE_VARIABLE_KINDS,
  STORE_VARIABLE_SOURCES,
} from '@/domain/classification';
import { USER_ROLES } from '@/domain/enums';
import { SCORECARD_KINDS } from '@/domain/scorecard';
import { dateText, iso, page, pageQuery, uuid } from './api-schemas';
import { pushStatusDto } from './api-schemas-notify';

// ---- live stock of the stores
export const stockLineDto = z.object({
  productId: uuid(),
  productName: z.string(),
  range: z.string(),
  /** The estimate: the last count minus what was sold since. Never below zero. */
  qty: z.number().int(),
  /** The last count, and what was sold after it. */
  countedQty: z.number().int(),
  soldSince: z.number().int(),
  /** Units that came in (delivery, transfer in) minus units that went out since the count (D139). */
  movedSince: z.number().int(),
  countedAt: iso(),
  /** BA_OPEN, BA_CLOSE or SPV: who counted. */
  source: z.enum(['BA_OPEN', 'BA_CLOSE', 'SPV']),
  status: z.enum(['OUT', 'LOW', 'OK']),
});
export type StockLineDto = z.infer<typeof stockLineDto>;

export const storeStockDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  classCode: z.string().nullable(),
  /** Units now, over the products that have a count. */
  totalQty: z.number().int(),
  skuCounted: z.number().int(),
  skuTotal: z.number().int(),
  outCount: z.number().int(),
  lowCount: z.number().int(),
  /** The oldest count among the products, so a reader sees how fresh the figures are. */
  oldestCountAt: iso().nullable(),
  /** Units sold at the store in the last 14 days: slow or fast moving. */
  soldLast14Days: z.number().int(),
});
export type StoreStockDto = z.infer<typeof storeStockDto>;

export const storeStockListDto = z.object({
  generatedAt: iso(),
  lowLevel: z.number().int(),
  stores: z.array(storeStockDto),
});
export type StoreStockListDto = z.infer<typeof storeStockListDto>;

export const storeStockQuery = z.object({
  regionId: uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

export const storeStockDetailDto = z.object({
  generatedAt: iso(),
  lowLevel: z.number().int(),
  store: storeStockDto,
  lines: z.array(stockLineDto),
});
export type StoreStockDetailDto = z.infer<typeof storeStockDetailDto>;

/** For one product: which stores are out and which hold a lot, to move stock between them. */
export const productStockDto = z.object({
  /** Units at or below this count as running low (the system setting). */
  lowLevel: z.number().int(),
  productId: uuid(),
  productName: z.string(),
  range: z.string(),
  stores: z.array(
    z.object({
      outletId: uuid(),
      outletName: z.string(),
      regionName: z.string(),
      qty: z.number().int(),
      status: z.enum(['OUT', 'LOW', 'OK']),
      /** Units of every product sold at the store in the last 14 days: is the store fast or slow. */
      soldLast14Days: z.number().int(),
      /** Units of this product sold at the store in the last 14 days. */
      productSold14Days: z.number().int(),
      countedAt: iso(),
    }),
  ),
});
export type ProductStockDto = z.infer<typeof productStockDto>;
export const productStockQuery = z.object({ regionId: uuid().optional() });

// ---- scorecard
const fieldOptions = z
  .object({
    maxLength: z.number().int().min(1).max(5000).optional(),
    unit: z.string().trim().max(40).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    maxFiles: z.number().int().min(1).max(10).optional(),
    rows: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    choices: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  })
  .strict();

export const scorecardFieldDto = z.object({
  key: z.string(),
  label: z.string(),
  section: z.string(),
  kind: z.enum(SCORECARD_KINDS),
  required: z.boolean(),
  help: z.string().nullable(),
  options: fieldOptions,
  sortOrder: z.number().int(),
  isActive: z.boolean(),
});
export type ScorecardFieldDto = z.infer<typeof scorecardFieldDto>;

export const scorecardFieldListDto = z.object({ items: z.array(scorecardFieldDto) });
export const scorecardFieldBody = z.object({
  /** Empty for a new question: the key is made from the label. */
  key: z
    .string()
    .regex(/^[a-z0-9_]{2,40}$/)
    .optional(),
  label: z.string().trim().min(3).max(300),
  section: z.string().trim().min(2).max(60),
  kind: z.enum(SCORECARD_KINDS),
  required: z.boolean(),
  help: z.string().trim().max(300).nullable().optional(),
  options: fieldOptions,
  sortOrder: z.number().int().min(0).max(100000),
  isActive: z.boolean(),
});
export type ScorecardFieldBody = z.infer<typeof scorecardFieldBody>;
export const scorecardFieldQuery = z.object({
  includeInactive: z.enum(['true', 'false']).default('false'),
});

/** The JSON part of the submission; the pictures are the other parts of the same form. */
export const scorecardSubmitData = z.object({
  clientUuid: uuid(),
  outletId: uuid(),
  clientTime: iso().optional(),
  answers: z.record(
    z.string().max(60),
    z.union([
      z.string().max(2000),
      z.number(),
      z.record(z.string().max(60), z.string().max(60)),
      z.null(),
    ]),
  ),
});
export type ScorecardSubmitData = z.infer<typeof scorecardSubmitData>;

export const scorecardDto = z.object({
  id: uuid(),
  outletId: uuid(),
  outletName: z.string(),
  regionName: z.string(),
  businessDate: dateText(),
  visitedByName: z.string(),
  yesCount: z.number().int(),
  yesTotal: z.number().int(),
  /** Percent of "Ya" over the yes or no questions; null when there were none. */
  scorePercent: z.number().nullable(),
  photoCount: z.number().int(),
  capturedAt: iso(),
  recordedAt: iso(),
  late: z.boolean(),
});
export type ScorecardDto = z.infer<typeof scorecardDto>;

export const scorecardPage = page(scorecardDto);
export const scorecardListQuery = pageQuery.extend({
  from: dateText().optional(),
  to: dateText().optional(),
  regionId: uuid().optional(),
  outletId: uuid().optional(),
});

export const scorecardDetailDto = scorecardDto.extend({
  answers: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.record(z.string(), z.string()), z.null()]),
  ),
  fields: z.array(scorecardFieldDto),
  photos: z.array(
    z.object({
      id: uuid(),
      fieldKey: z.string(),
      fileName: z.string(),
      sizeBytes: z.number().int(),
    }),
  ),
});
export type ScorecardDetailDto = z.infer<typeof scorecardDetailDto>;

// ---- classification
export const storeVariableDto = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(STORE_VARIABLE_KINDS),
  unit: z.string().nullable(),
  choices: z.array(z.string()),
  source: z.enum(STORE_VARIABLE_SOURCES),
  sourceConfig: z.object({
    days: z.number().int().optional(),
    fieldKey: z.string().optional(),
    attribute: z.enum(OUTLET_ATTRIBUTES).optional(),
  }),
  isActive: z.boolean(),
});
export type StoreVariableDto = z.infer<typeof storeVariableDto>;

export const storeVariableBody = z.object({
  key: z
    .string()
    .regex(/^[a-z0-9_]{2,40}$/)
    .optional(),
  label: z.string().trim().min(3).max(120),
  kind: z.enum(STORE_VARIABLE_KINDS),
  unit: z.string().trim().max(40).nullable().optional(),
  choices: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  source: z.enum(STORE_VARIABLE_SOURCES),
  sourceConfig: z
    .object({
      days: z.number().int().min(1).max(365).optional(),
      fieldKey: z.string().max(40).optional(),
    })
    .strict()
    .default({}),
  isActive: z.boolean(),
});
export type StoreVariableBody = z.infer<typeof storeVariableBody>;

export const conditionDto = z.object({
  variable: z.string().min(2).max(40),
  op: z.enum(CONDITION_OPS),
  value: z.union([
    z.number(),
    z.string().max(200),
    z.boolean(),
    z.array(z.string().max(200)).max(30),
  ]),
});

export const classRuleDto = z.object({
  id: uuid(),
  name: z.string(),
  match: z.enum(['ALL', 'ANY']),
  conditions: z.array(conditionDto),
  isActive: z.boolean(),
});
export const storeClassDto = z.object({
  id: uuid(),
  code: z.string(),
  label: z.string(),
  rank: z.number().int(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  rules: z.array(classRuleDto),
});
export type StoreClassDto = z.infer<typeof storeClassDto>;

export const classificationConfigDto = z.object({
  variables: z.array(storeVariableDto),
  classes: z.array(storeClassDto),
});
export type ClassificationConfigDto = z.infer<typeof classificationConfigDto>;

export const storeClassBody = z.object({
  code: z.string().regex(/^[A-Za-z0-9]{1,4}$/),
  label: z.string().trim().min(1).max(60),
  rank: z.number().int().min(0).max(1000),
  isDefault: z.boolean(),
  isActive: z.boolean(),
});
export type StoreClassBody = z.infer<typeof storeClassBody>;

export const classRuleBody = z.object({
  name: z.string().trim().min(2).max(80),
  match: z.enum(['ALL', 'ANY']),
  conditions: z.array(conditionDto).min(1).max(12),
  isActive: z.boolean(),
});
export type ClassRuleBody = z.infer<typeof classRuleBody>;

export const storeVariableValueBody = z.object({
  value: z.union([z.number(), z.string().max(200), z.boolean(), z.null()]),
});

/** The class a person set for a store by their own judgement (R6). */
export const manualClassDto = z.object({
  classCode: z.string(),
  note: z.string().nullable(),
  setByName: z.string(),
  setAt: iso(),
});
export type ManualClassDto = z.infer<typeof manualClassDto>;

export const storeClassificationDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  guardianName: z.string(),
  city: z.string(),
  regionName: z.string(),
  /** The class in force: the manual class when there is one, else the computed class. */
  classCode: z.string().nullable(),
  /** The class the rules give, whatever a person set. */
  computedClassCode: z.string().nullable(),
  manual: manualClassDto.nullable(),
  ruleName: z.string().nullable(),
  /** The value of every variable that has one, by key. */
  values: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
});
export type StoreClassificationDto = z.infer<typeof storeClassificationDto>;

export const classificationResultDto = z.object({
  generatedAt: iso(),
  stores: z.array(storeClassificationDto),
  counts: z.record(z.string(), z.number().int()),
});
export type ClassificationResultDto = z.infer<typeof classificationResultDto>;

export const classificationQuery = z.object({ regionId: uuid().optional() });

/** A store's classification with the reason, rule by rule. */
export const classificationExplainDto = z.object({
  outletId: uuid(),
  outletName: z.string(),
  classCode: z.string().nullable(),
  computedClassCode: z.string().nullable(),
  manual: manualClassDto.nullable(),
  ruleName: z.string().nullable(),
  /** The answer in one sentence, for the top of the dialog. */
  reason: z.string(),
  values: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
  trace: z.array(
    z.object({
      classCode: z.string(),
      rules: z.array(
        z.object({
          ruleId: uuid(),
          ruleName: z.string(),
          /** The place of the rule among the active rules of its class, from 1. */
          position: z.number().int(),
          /** The conditions as one phrase. */
          summary: z.string(),
          matched: z.boolean(),
          /** For a rule that did not match: what was wrong, one phrase each. */
          whyNot: z.array(z.string()),
          conditions: z.array(
            z.object({
              variable: z.string(),
              label: z.string(),
              op: z.enum(CONDITION_OPS),
              expected: z.union([z.number(), z.string(), z.boolean(), z.array(z.string())]),
              actual: z.union([z.number(), z.string(), z.boolean(), z.null()]),
              result: z.boolean().nullable(),
            }),
          ),
        }),
      ),
    }),
  ),
});
export type ClassificationExplainDto = z.infer<typeof classificationExplainDto>;

// ---- activity feed
export const ACTIVITY_KINDS = [
  'SHIFT_OPENED',
  'SHIFT_CLOSED',
  'SALE',
  'TRAFFIC',
  'STOCK_VISIT',
  'SCORECARD',
  'DAY_OFF',
] as const;
export const activityDto = z.object({
  kind: z.enum(ACTIVITY_KINDS),
  at: iso(),
  actorName: z.string(),
  actorRole: z.enum(USER_ROLES),
  /** Null for a day off, which belongs to a DA and not to a store. */
  outletId: uuid().nullable(),
  /** The store, or for a day off the region of the DA. */
  outletName: z.string(),
  summary: z.string(),
  /** Where the record can be read in full. */
  href: z.string().nullable(),
});
export type ActivityDto = z.infer<typeof activityDto>;
export const activityListDto = z.object({ generatedAt: iso(), items: z.array(activityDto) });
export type ActivityListDto = z.infer<typeof activityListDto>;
export const activityQuery = z.object({
  kind: z.enum(ACTIVITY_KINDS).optional(),
  outletId: uuid().optional(),
  regionId: uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

// ---- Superadmin: system
export const systemInfoDto = z.object({
  generatedAt: iso(),
  app: z.object({ version: z.string(), uptimeSeconds: z.number().int(), nodeVersion: z.string() }),
  database: z.object({
    version: z.string(),
    sizeBytes: z.number(),
    connections: z.number().int(),
    migrationsApplied: z.number().int(),
    latencyMs: z.number(),
  }),
  tables: z.array(z.object({ name: z.string(), rows: z.number().int(), sizeBytes: z.number() })),
  demoData: z.object({
    users: z.number().int(),
    outlets: z.number().int(),
    shifts: z.number().int(),
  }),
  backups: z.object({
    folderVisible: z.boolean(),
    files: z.array(z.object({ name: z.string(), sizeBytes: z.number(), modifiedAt: iso() })),
  }),
  settings: z.object({
    appUrl: z.string(),
    trustedProxy: z.string(),
    anomalyJob: z.string(),
    logLevel: z.string(),
  }),
  /** Web Push as the server sees it (R10): keys, the minute by minute job, devices and sends. */
  push: z.object({
    status: pushStatusDto,
    job: z.object({
      startedAt: iso().nullable(),
      lastRunAt: iso().nullable(),
      lastSent: z.number().int(),
      lastError: z.string().nullable(),
    }),
    devices: z.number().int(),
    people: z.number().int(),
    failing: z.number().int(),
    sentLast24h: z.number().int(),
  }),
});
export type SystemInfoDto = z.infer<typeof systemInfoDto>;

export const sessionRowDto = z.object({
  id: uuid(),
  userId: uuid(),
  username: z.string(),
  fullName: z.string(),
  role: z.enum(USER_ROLES),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  lastSeenAt: iso(),
  createdAt: iso(),
  expiresAt: iso(),
  /** The session of the person asking: it cannot be signed out from here. */
  isCurrent: z.boolean(),
});
export type SessionRowDto = z.infer<typeof sessionRowDto>;
export const sessionListDto = z.object({ items: z.array(sessionRowDto) });

export const setPasswordBody = z.object({ password: z.string().min(1).max(128) });
export const lockoutRowDto = z.object({
  username: z.string(),
  failures: z.number().int(),
  lastAt: iso(),
});
export const lockoutListDto = z.object({ items: z.array(lockoutRowDto) });
export const loginActivityDto = z.object({
  items: z.array(
    z.object({
      username: z.string(),
      ip: z.string().nullable(),
      succeeded: z.boolean(),
      at: iso(),
    }),
  ),
});
export type LoginActivityDto = z.infer<typeof loginActivityDto>;
export const loginActivityQuery = z.object({
  failedOnly: z.enum(['true', 'false']).default('false'),
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

// ---- manual class, value matrix and preview (R6)
export const manualListDto = z.object({
  generatedAt: iso(),
  /** The classes a person may choose (active ones), best first. */
  classes: z.array(z.object({ code: z.string(), label: z.string(), isDefault: z.boolean() })),
  stores: z.array(storeClassificationDto),
});
export type ManualListDto = z.infer<typeof manualListDto>;

export const manualClassBody = z.object({
  /** The class to set, or null to clear the manual class. */
  classCode: z
    .string()
    .regex(/^[A-Za-z0-9]{1,4}$/)
    .nullable(),
  note: z.string().trim().max(300).optional(),
});
export const manualBulkBody = manualClassBody.extend({
  outletIds: z.array(uuid()).min(1).max(200),
});
export const manualBulkDto = z.object({ changed: z.number().int(), unchanged: z.number().int() });

export const matrixDto = z.object({
  variables: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: z.enum(STORE_VARIABLE_KINDS),
      unit: z.string().nullable(),
      choices: z.array(z.string()),
      /** The rules that read this variable, as "Kelas A: nama aturan". */
      usedBy: z.array(z.string()),
    }),
  ),
  stores: z.array(
    z.object({
      outletId: uuid(),
      outletName: z.string(),
      regionId: uuid(),
      regionName: z.string(),
      values: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
    }),
  ),
});
export type MatrixDto = z.infer<typeof matrixDto>;

export const matrixBulkBody = z.object({
  entries: z
    .array(
      z.object({
        outletId: uuid(),
        key: z.string().regex(/^[a-z0-9_]{2,40}$/),
        value: z.union([z.number(), z.string().max(200), z.boolean(), z.null()]),
      }),
    )
    .min(1)
    .max(2000),
});
export const matrixBulkDto = z.object({ applied: z.number().int(), unchanged: z.number().int() });

/** What a change of rules would do to the classes, before it is saved. */
export const previewBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('rule'),
    classCode: z.string().regex(/^[A-Za-z0-9]{1,4}$/),
    /** The rule being changed, or null for a new one. */
    ruleId: uuid().nullable(),
    rule: classRuleBody,
  }),
  z.object({ kind: z.literal('class'), input: storeClassBody }),
]);
export const previewDto = z.object({
  total: z.number().int(),
  changed: z.number().int(),
  before: z.record(z.string(), z.number().int()),
  after: z.record(z.string(), z.number().int()),
  stores: z.array(
    z.object({
      outletId: uuid(),
      outletName: z.string(),
      regionName: z.string(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
});
export type PreviewDto = z.infer<typeof previewDto>;
export type PreviewBody = z.infer<typeof previewBody>;
