import { and, asc, desc, eq, gte, ilike, lt, lte, or, type SQL } from 'drizzle-orm';
import { businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import {
  DEFAULT_SCORECARD_FIELDS,
  fieldKeyFromLabel,
  MAX_PHOTO_BYTES,
  type ScorecardField,
  scoreScorecard,
  validateScorecard,
} from '@/domain/scorecard';
import { resolveOccurredAt, syncLagMinutes } from '@/domain/shift';
import type {
  ScorecardDetailDto,
  ScorecardDto,
  ScorecardFieldBody,
  ScorecardFieldDto,
  ScorecardSubmitData,
} from '@/lib/api-schemas-store';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import {
  outlets,
  regions,
  scorecardFields,
  scorecardPhotos,
  scorecards,
  users,
} from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { sniffImage } from '../security/image';
import { likePattern } from './search';
import { getSettings } from './settings';
import type { Actor } from './users';

/** A picture that arrived with the form. */
export type UploadedPhoto = { fieldKey: string; fileName: string; bytes: Uint8Array };

/** The most pictures and bytes one form may carry, whatever the questions say. */
export const MAX_PHOTOS_PER_FORM = 12;
export const MAX_FORM_BYTES = 60 * 1024 * 1024;

type FieldRow = typeof scorecardFields.$inferSelect;
const toField = (row: FieldRow): ScorecardField => ({
  key: row.key,
  label: row.label,
  section: row.section,
  kind: row.kind as ScorecardField['kind'],
  required: row.required,
  help: row.help,
  options: row.options,
  sortOrder: row.sortOrder,
  isActive: row.isActive,
});

/** The questions of the owner's form exist from the first use; nothing to set up by hand (D126). */
export async function ensureScorecardDefaults(db: Db | Tx): Promise<void> {
  const [any] = await db.select({ id: scorecardFields.id }).from(scorecardFields).limit(1);
  if (any) return;
  await db
    .insert(scorecardFields)
    .values(DEFAULT_SCORECARD_FIELDS.map((field) => ({ id: newId(), ...field })))
    .onConflictDoNothing();
}

export async function listScorecardFields(
  db: Db | Tx,
  includeInactive: boolean,
): Promise<ScorecardFieldDto[]> {
  await ensureScorecardDefaults(db);
  const rows = await db
    .select()
    .from(scorecardFields)
    .where(includeInactive ? undefined : eq(scorecardFields.isActive, true))
    .orderBy(asc(scorecardFields.sortOrder), asc(scorecardFields.key));
  return rows.map(toField);
}

function checkFieldOptions(body: ScorecardFieldBody): void {
  const bad = (path: string, message: string) => {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
  };
  const { kind, options } = body;
  if (kind === 'MATRIX') {
    const rows = options.rows ?? [];
    const choices = options.choices ?? [];
    if (rows.length < 1) bad('options.rows', 'required');
    if (choices.length < 2) bad('options.choices', 'too_few');
    if (new Set(rows).size !== rows.length) bad('options.rows', 'duplicate');
    if (new Set(choices).size !== choices.length) bad('options.choices', 'duplicate');
  }
  if (
    kind === 'NUMBER' &&
    options.min !== undefined &&
    options.max !== undefined &&
    options.min > options.max
  ) {
    bad('options.min', 'above_max');
  }
}

/** Adds a question or changes one. The kind of a question that exists cannot change. */
export async function saveScorecardField(
  db: Db,
  context: RequestContext,
  input: ScorecardFieldBody,
  now: Date,
): Promise<ScorecardFieldDto> {
  checkFieldOptions(input);
  return db.transaction(async (tx) => {
    await ensureScorecardDefaults(tx);
    const key = input.key ?? (await freeKey(tx, fieldKeyFromLabel(input.label)));
    const [before] = await tx.select().from(scorecardFields).where(eq(scorecardFields.key, key));
    const values = {
      label: input.label,
      section: input.section,
      kind: input.kind,
      required: input.required,
      help: input.help || null,
      options: input.options,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      updatedAt: now,
    };
    if (before) {
      if (before.kind !== input.kind) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'kind', message: 'cannot_change' }],
        });
      }
      await tx.update(scorecardFields).set(values).where(eq(scorecardFields.id, before.id));
    } else {
      if (input.key) throw new AppError('NOT_FOUND');
      await tx.insert(scorecardFields).values({ id: newId(), key, ...values });
    }
    await writeAudit(tx, context, {
      action: before ? 'scorecard_field.updated' : 'scorecard_field.created',
      entityType: 'scorecard_field',
      entityId: key,
      before: before ? toField(before) : null,
      after: { key, ...values },
    });
    const [after] = await tx.select().from(scorecardFields).where(eq(scorecardFields.key, key));
    return toField(after as FieldRow);
  });
}

async function freeKey(tx: Tx, base: string): Promise<string> {
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base.slice(0, 36)}_${n + 1}`;
    const [taken] = await tx
      .select({ id: scorecardFields.id })
      .from(scorecardFields)
      .where(eq(scorecardFields.key, candidate));
    if (!taken) return candidate;
  }
  return `${base.slice(0, 30)}_${newId().slice(-8)}`;
}

// ---- submit

const cardColumns = {
  id: scorecards.id,
  outletId: scorecards.outletId,
  outletName: outlets.name,
  regionName: regions.name,
  businessDate: scorecards.businessDate,
  visitedByName: users.fullName,
  yesCount: scorecards.yesCount,
  yesTotal: scorecards.yesTotal,
  photoCount: scorecards.photoCount,
  capturedAt: scorecards.capturedAt,
  recordedAt: scorecards.recordedAt,
  late: scorecards.late,
};

type CardRow = {
  id: string;
  outletId: string;
  outletName: string;
  regionName: string;
  businessDate: string;
  visitedByName: string;
  yesCount: number;
  yesTotal: number;
  photoCount: number;
  capturedAt: Date;
  recordedAt: Date;
  late: boolean;
};

const toCardDto = (row: CardRow): ScorecardDto => ({
  id: row.id,
  outletId: row.outletId,
  outletName: row.outletName,
  regionName: row.regionName,
  businessDate: row.businessDate,
  visitedByName: row.visitedByName,
  yesCount: row.yesCount,
  yesTotal: row.yesTotal,
  scorePercent: row.yesTotal === 0 ? null : Math.round((row.yesCount / row.yesTotal) * 1000) / 10,
  photoCount: row.photoCount,
  capturedAt: row.capturedAt.toISOString(),
  recordedAt: row.recordedAt.toISOString(),
  late: row.late,
});

function cardQuery(db: Db | Tx) {
  return db
    .select(cardColumns)
    .from(scorecards)
    .innerJoin(outlets, eq(outlets.id, scorecards.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(users, eq(users.id, scorecards.visitedBy));
}

/**
 * Records a visit: the answers against the questions in force, the pictures after a look at what
 * they really are, and the score. Idempotent on the client id. The questions are copied into the
 * record, so changing the form later never changes what an old visit says.
 */
export async function createScorecard(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: ScorecardSubmitData,
  photos: UploadedPhoto[],
  now: Date,
): Promise<ScorecardDetailDto> {
  const [dupe] = await db
    .select({ id: scorecards.id, by: scorecards.visitedBy })
    .from(scorecards)
    .where(eq(scorecards.clientUuid, input.clientUuid));
  if (dupe) {
    if (dupe.by !== actor.id) throw new AppError('CONFLICT', { field: 'clientUuid' });
    return getScorecard(db, dupe.id);
  }

  const fields = await listScorecardFields(db, false);
  const photoCounts: Record<string, number> = {};
  for (const photo of photos) photoCounts[photo.fieldKey] = (photoCounts[photo.fieldKey] ?? 0) + 1;
  const issues = validateScorecard(fields, input.answers, photoCounts);
  if (photos.length > MAX_PHOTOS_PER_FORM) issues.push({ path: 'photos', message: 'too_many' });
  const checked: Array<UploadedPhoto & { mime: string }> = [];
  for (const photo of photos) {
    if (photo.bytes.length === 0 || photo.bytes.length > MAX_PHOTO_BYTES) {
      throw new AppError('FILE_TOO_LARGE', { maxMb: Math.floor(MAX_PHOTO_BYTES / 1_048_576) });
    }
    const mime = sniffImage(photo.bytes);
    if (!mime) throw new AppError('FILE_TYPE_UNSUPPORTED', { field: photo.fieldKey });
    checked.push({ ...photo, mime });
  }
  if (issues.length > 0) throw new AppError('VALIDATION_FAILED', { fields: issues });

  const settings = await getSettings(db);
  const clientTime = input.clientTime ? new Date(input.clientTime) : null;
  const { occurredAt } = resolveOccurredAt(clientTime, now);
  const lag = syncLagMinutes(clientTime, now);
  const late = lag !== null && lag > settings.late_sync_minutes;
  const score = scoreScorecard(fields, input.answers);

  try {
    const id = await db.transaction(async (tx) => {
      const [outlet] = await tx
        .select({ id: outlets.id, isActive: outlets.isActive, isDummy: outlets.isDummy })
        .from(outlets)
        .where(eq(outlets.id, input.outletId));
      if (!outlet) throw new AppError('NOT_FOUND');
      if (!outlet.isActive) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'outletId', message: 'inactive' }],
        });
      }
      const cardId = newId();
      await tx.insert(scorecards).values({
        id: cardId,
        clientUuid: input.clientUuid,
        outletId: input.outletId,
        businessDate: businessDateOf(occurredAt),
        visitedBy: actor.id,
        answers: input.answers,
        fieldsSnapshot: fields,
        yesCount: score.yes,
        yesTotal: score.total,
        photoCount: checked.length,
        capturedAt: occurredAt,
        recordedAt: now,
        late,
        isDummy: outlet.isDummy,
      });
      for (const photo of checked) {
        await tx.insert(scorecardPhotos).values({
          id: newId(),
          scorecardId: cardId,
          fieldKey: photo.fieldKey,
          fileName: photo.fileName.slice(0, 120),
          mimeType: photo.mime,
          sizeBytes: photo.bytes.length,
          data: Buffer.from(photo.bytes),
        });
      }
      await writeAudit(tx, context, {
        action: 'scorecard.created',
        entityType: 'scorecard',
        entityId: cardId,
        after: {
          outletId: input.outletId,
          yes: score.yes,
          total: score.total,
          photos: checked.length,
        },
      });
      return cardId;
    });
    return getScorecard(db, id);
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) {
      const [again] = await db
        .select({ id: scorecards.id, by: scorecards.visitedBy })
        .from(scorecards)
        .where(eq(scorecards.clientUuid, input.clientUuid));
      if (again && again.by === actor.id) return getScorecard(db, again.id);
    }
    throw error;
  }
}

export async function getScorecard(db: Db | Tx, id: string): Promise<ScorecardDetailDto> {
  const [row] = await cardQuery(db).where(eq(scorecards.id, id));
  if (!row) throw new AppError('NOT_FOUND');
  const [card] = await db
    .select({ answers: scorecards.answers, fields: scorecards.fieldsSnapshot })
    .from(scorecards)
    .where(eq(scorecards.id, id));
  const photos = await db
    .select({
      id: scorecardPhotos.id,
      fieldKey: scorecardPhotos.fieldKey,
      fileName: scorecardPhotos.fileName,
      sizeBytes: scorecardPhotos.sizeBytes,
    })
    .from(scorecardPhotos)
    .where(eq(scorecardPhotos.scorecardId, id))
    .orderBy(asc(scorecardPhotos.createdAt));
  return {
    ...toCardDto(row),
    answers: (card?.answers ?? {}) as ScorecardDetailDto['answers'],
    fields: card?.fields ?? [],
    photos,
  };
}

export async function getScorecardPhoto(
  db: Db,
  id: string,
): Promise<{ bytes: Buffer; mime: string; fileName: string }> {
  const [photo] = await db
    .select({
      data: scorecardPhotos.data,
      mime: scorecardPhotos.mimeType,
      fileName: scorecardPhotos.fileName,
    })
    .from(scorecardPhotos)
    .where(eq(scorecardPhotos.id, id));
  if (!photo) throw new AppError('NOT_FOUND');
  return { bytes: photo.data, mime: photo.mime, fileName: photo.fileName };
}

export type ScorecardFilters = {
  from?: string | undefined;
  to?: string | undefined;
  regionId?: string | undefined;
  outletId?: string | undefined;
  q?: string | undefined;
  limit: number;
  cursor?: string | undefined;
};

export async function listScorecards(
  db: Db,
  filters: ScorecardFilters,
): Promise<{ items: ScorecardDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (filters.from) conditions.push(gte(scorecards.businessDate, filters.from));
  if (filters.to) conditions.push(lte(scorecards.businessDate, filters.to));
  if (filters.outletId) conditions.push(eq(scorecards.outletId, filters.outletId));
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  if (filters.q) conditions.push(ilike(outlets.name, likePattern(filters.q)));
  if (filters.cursor) {
    const [time, id] = decodeCursor(filters.cursor, 2) as [string, string];
    const after = or(
      lt(scorecards.recordedAt, new Date(time)),
      and(eq(scorecards.recordedAt, new Date(time)), lt(scorecards.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await cardQuery(db)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(scorecards.recordedAt), desc(scorecards.id))
    .limit(filters.limit + 1);
  const more = rows.length > filters.limit;
  const items = rows.slice(0, filters.limit);
  const last = items.at(-1);
  return {
    items: items.map(toCardDto),
    nextCursor: more && last ? encodeCursor([last.recordedAt.toISOString(), last.id]) : null,
  };
}
