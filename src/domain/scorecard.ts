/**
 * The store scorecard (D126): what a supervisor checks at a Guardian store, as a list of questions
 * the Manager can change. Everything here is pure: the questions, how an answer is checked and how
 * the score is worked out. The same rules run in the browser (to show what is missing) and on the
 * server (which decides).
 */

export const SCORECARD_KINDS = ['YESNO', 'TEXT', 'NUMBER', 'PHOTO', 'MATRIX'] as const;
export type ScorecardKind = (typeof SCORECARD_KINDS)[number];

export type ScorecardFieldOptions = {
  /** TEXT: longest answer. */
  maxLength?: number | undefined;
  /** NUMBER: unit shown next to the box, and the range accepted. */
  unit?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /** PHOTO: how many pictures at most. */
  maxFiles?: number | undefined;
  /** MATRIX: a row per thing to rate (for example a competitor) and the choices of every row. */
  rows?: string[] | undefined;
  choices?: string[] | undefined;
};

export type ScorecardField = {
  key: string;
  label: string;
  section: string;
  kind: ScorecardKind;
  required: boolean;
  help: string | null;
  options: ScorecardFieldOptions;
  sortOrder: number;
  isActive: boolean;
};

export type ScorecardAnswer = 'YA' | 'TIDAK' | string | number | Record<string, string> | null;
export type ScorecardAnswers = Record<string, ScorecardAnswer>;

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DEFAULT_TEXT_MAX = 1000;
export const DEFAULT_NUMBER_MAX = 1_000_000;

export type ScorecardIssue = { path: string; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks the answers against the questions in force. `photoCounts` is how many pictures arrived for
 * each PHOTO question (the pictures themselves travel apart from the answers).
 */
export function validateScorecard(
  fields: readonly ScorecardField[],
  answers: Record<string, unknown>,
  photoCounts: Record<string, number> = {},
): ScorecardIssue[] {
  const issues: ScorecardIssue[] = [];
  const active = fields.filter((field) => field.isActive);
  const known = new Set(active.map((field) => field.key));
  for (const key of Object.keys(answers)) {
    if (!known.has(key)) issues.push({ path: key, message: 'unknown_field' });
  }
  for (const [key, count] of Object.entries(photoCounts)) {
    if (!known.has(key) && count > 0) issues.push({ path: key, message: 'unknown_field' });
  }
  for (const field of active) {
    const value = answers[field.key];
    const empty = value === undefined || value === null || value === '';
    const { options } = field;
    switch (field.kind) {
      case 'YESNO':
        if (empty) {
          if (field.required) issues.push({ path: field.key, message: 'required' });
        } else if (value !== 'YA' && value !== 'TIDAK') {
          issues.push({ path: field.key, message: 'invalid' });
        }
        break;
      case 'TEXT':
        if (empty) {
          if (field.required) issues.push({ path: field.key, message: 'required' });
        } else if (typeof value !== 'string') {
          issues.push({ path: field.key, message: 'invalid' });
        } else if (value.trim().length > (options.maxLength ?? DEFAULT_TEXT_MAX)) {
          issues.push({ path: field.key, message: 'too_long' });
        } else if (field.required && value.trim() === '') {
          issues.push({ path: field.key, message: 'required' });
        }
        break;
      case 'NUMBER':
        if (empty) {
          if (field.required) issues.push({ path: field.key, message: 'required' });
        } else if (typeof value !== 'number' || !Number.isFinite(value)) {
          issues.push({ path: field.key, message: 'invalid' });
        } else if (value < (options.min ?? 0) || value > (options.max ?? DEFAULT_NUMBER_MAX)) {
          issues.push({ path: field.key, message: 'out_of_range' });
        }
        break;
      case 'PHOTO': {
        const count = photoCounts[field.key] ?? 0;
        if (count === 0 && field.required) issues.push({ path: field.key, message: 'required' });
        if (count > (options.maxFiles ?? 1)) issues.push({ path: field.key, message: 'too_many' });
        break;
      }
      case 'MATRIX': {
        const rows = options.rows ?? [];
        const choices = options.choices ?? [];
        if (empty) {
          if (field.required) issues.push({ path: field.key, message: 'required' });
          break;
        }
        if (!isRecord(value)) {
          issues.push({ path: field.key, message: 'invalid' });
          break;
        }
        for (const row of Object.keys(value)) {
          if (!rows.includes(row)) {
            issues.push({ path: `${field.key}.${row}`, message: 'unknown_field' });
          }
        }
        for (const row of rows) {
          const picked = value[row];
          if (picked === undefined || picked === null || picked === '') {
            if (field.required) issues.push({ path: `${field.key}.${row}`, message: 'required' });
          } else if (typeof picked !== 'string' || !choices.includes(picked)) {
            issues.push({ path: `${field.key}.${row}`, message: 'invalid' });
          }
        }
        break;
      }
    }
  }
  return issues;
}

/** The score: how many of the yes or no questions were answered "Ya". */
export function scoreScorecard(
  fields: readonly ScorecardField[],
  answers: Record<string, unknown>,
): { yes: number; total: number; percent: number | null } {
  let yes = 0;
  let total = 0;
  for (const field of fields) {
    if (!field.isActive || field.kind !== 'YESNO') continue;
    const value = answers[field.key];
    if (value === 'YA') {
      yes += 1;
      total += 1;
    } else if (value === 'TIDAK') {
      total += 1;
    }
  }
  return { yes, total, percent: total === 0 ? null : Math.round((yes / total) * 1000) / 10 };
}

/** A key for a question a Manager adds: lowercase letters, digits and underscores. */
export function fieldKeyFromLabel(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  // a key has at least two characters (database check); "A?!" would leave only one
  return slug.length >= 2 ? slug : 'pertanyaan';
}

export const COMPETITORS = ['LRP', 'BIODERMA', 'CETAPHIL', 'LABORE', 'ERHA'] as const;
export const SALES_BUCKETS = ['<10 jt', '10-15 jt', '15-25 jt', '25-40 jt', '>40 jt'] as const;

const yesNo = (key: string, label: string, sortOrder: number, section: string): ScorecardField => ({
  key,
  label,
  section,
  kind: 'YESNO',
  required: true,
  help: null,
  options: {},
  sortOrder,
  isActive: true,
});

/** The questions of the form the owner gave (D126). The Manager can change every one of them. */
export const DEFAULT_SCORECARD_FIELDS: ScorecardField[] = [
  yesNo('planogram_sesuai', 'Planogram apakah sudah sesuai?', 10, 'Penilaian toko'),
  yesNo('header_logo', 'Header: apakah sudah terdapat logo URIAGE?', 20, 'Penilaian toko'),
  yesNo(
    'hero_eye_level',
    'Hero product di eye level (Cica Daily dan Thermal Water)?',
    30,
    'Penilaian toko',
  ),
  yesNo('price_tag', 'Price tag sudah benar?', 40, 'Penilaian toko'),
  yesNo('tester_tersedia', 'Tester tersedia?', 50, 'Penilaian toko'),
  yesNo('stok_lengkap', 'Apakah stok lengkap untuk semua SKU?', 60, 'Penilaian toko'),
  {
    key: 'foto_planogram',
    label: 'Foto planogram shelf',
    section: 'Penilaian toko',
    kind: 'PHOTO',
    required: true,
    help: 'Satu foto. Maksimal 10 MB.',
    options: { maxFiles: 1 },
    sortOrder: 70,
    isActive: true,
  },
  {
    key: 'catatan_planogram',
    label: 'Catatan perihal planogram yang belum sesuai atau lainnya',
    section: 'Penilaian toko',
    kind: 'TEXT',
    required: false,
    help: null,
    options: { maxLength: 1000 },
    sortOrder: 80,
    isActive: true,
  },
  yesNo(
    'ada_promosi',
    'Apakah terdapat promosi URIAGE di lokasi store (end gondola, standee, CSS, videotron, dll)?',
    90,
    'Promosi',
  ),
  {
    key: 'foto_promosi',
    label: 'Foto promosi URIAGE (end gondola, standee, CSS, videotron, dll)',
    section: 'Promosi',
    kind: 'PHOTO',
    required: false,
    help: 'Sampai 5 foto. Maksimal 10 MB per foto.',
    options: { maxFiles: 5 },
    sortOrder: 100,
    isActive: true,
  },
  {
    key: 'catatan_promosi',
    label: 'Catatan perihal promosi yang sedang berjalan (misalnya ketidaksesuaian atau revisi)',
    section: 'Promosi',
    kind: 'TEXT',
    required: false,
    help: null,
    options: { maxLength: 1000 },
    sortOrder: 110,
    isActive: true,
  },
  {
    key: 'traffic_weekday',
    label: 'Estimasi traffic store area Derma di weekday (Senin sampai Jumat)',
    section: 'Traffic dan kompetitor',
    kind: 'NUMBER',
    required: false,
    help: 'Menurut info store manager. Orang per hari.',
    options: { unit: 'orang per hari', min: 0, max: 100000 },
    sortOrder: 120,
    isActive: true,
  },
  {
    key: 'traffic_weekend',
    label: 'Estimasi traffic store area Derma di weekend (Sabtu dan Minggu)',
    section: 'Traffic dan kompetitor',
    kind: 'NUMBER',
    required: false,
    help: 'Menurut info store manager. Orang per hari.',
    options: { unit: 'orang per hari', min: 0, max: 100000 },
    sortOrder: 130,
    isActive: true,
  },
  {
    key: 'sales_kompetitor',
    label: 'Data sales bulanan kompetitor (per info store manager)',
    section: 'Traffic dan kompetitor',
    kind: 'MATRIX',
    required: true,
    help: 'Pilih rentang penjualan per bulan untuk tiap merek.',
    options: { rows: [...COMPETITORS], choices: [...SALES_BUCKETS] },
    sortOrder: 140,
    isActive: true,
  },
];
