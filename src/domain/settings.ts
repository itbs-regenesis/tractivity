/**
 * Operator settings: the single description of every setting (its type, limits and default).
 * The API validates against it, the settings screen renders from it, and services read the
 * effective values with `effectiveSettings`. Stored values live in app_settings.
 */

export type SettingKind = 'int' | 'number' | 'clock';

export type SettingSpec = {
  kind: SettingKind;
  min?: number;
  max?: number;
  default: number | string;
};

export const SETTING_SPECS = {
  /** Attainment below this percentage is red. */
  status_red_below: { kind: 'int', min: 1, max: 500, default: 70 },
  /** Attainment at or above this percentage is green; in between is yellow. */
  status_green_from: { kind: 'int', min: 1, max: 500, default: 100 },
  /** Largest stock count per product (opening and closing). */
  max_stock_qty: { kind: 'int', min: 1, max: 100000, default: 999 },
  /** Largest quantity of one product in one sale. */
  max_sale_item_qty: { kind: 'int', min: 1, max: 1000, default: 50 },
  /** A DA can cancel a just saved sale without a reason for this many minutes. */
  cancel_window_minutes: { kind: 'int', min: 0, max: 120, default: 5 },
  /** Client and server time further apart than this is flagged as a delayed sync. */
  late_sync_minutes: { kind: 'int', min: 1, max: 1440, default: 30 },
  /** This many sales inside the window below count as a burst. */
  burst_count: { kind: 'int', min: 2, max: 100, default: 5 },
  burst_window_seconds: { kind: 'int', min: 5, max: 3600, default: 60 },
  /** Reasonable hours, used when an outlet has no opening hours of its own. */
  hours_start: { kind: 'clock', default: '08:00' },
  hours_end: { kind: 'clock', default: '22:00' },
  /** How far the best Guardian product match must lead the second best to be taken without asking. */
  guardian_match_margin: { kind: 'number', min: 0.01, max: 0.3, default: 0.05 },
  /** A session with no activity for this many minutes is over (R3.4). Superadmin only. */
  session_idle_minutes: { kind: 'int', min: 5, max: 60, default: 20 },
  /** A session is over this many hours after sign in, whatever the activity (R3.4). Superadmin only. */
  session_absolute_hours: { kind: 'int', min: 1, max: 72, default: 12 },
  /** A shelf count at or below this many units is low stock (SPV stock visits). */
  low_stock_units: { kind: 'int', min: 0, max: 999, default: 3 },
  /** A shop that no supervisor counted for this many days is shown as not checked lately. */
  stock_visit_stale_days: { kind: 'int', min: 1, max: 90, default: 14 },
  /** A DA whose units per active day exceed the others' mean by this many standard deviations. */
  outlier_sd: { kind: 'number', min: 0.5, max: 10, default: 2.5 },
} as const satisfies Record<string, SettingSpec>;

export type SettingKey = keyof typeof SETTING_SPECS;

/** Settings only the Superadmin may change: they decide how long anyone stays signed in. */
export const SUPERADMIN_ONLY_SETTINGS: readonly SettingKey[] = [
  'session_idle_minutes',
  'session_absolute_hours',
];
export const SETTING_KEYS = Object.keys(SETTING_SPECS) as SettingKey[];

export type EffectiveSettings = {
  [K in SettingKey]: (typeof SETTING_SPECS)[K]['kind'] extends 'clock' ? string : number;
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the problem with a candidate value, or null when it is acceptable. */
export function settingProblem(key: SettingKey, value: unknown): string | null {
  const spec: SettingSpec = SETTING_SPECS[key];
  if (spec.kind === 'clock') {
    return typeof value === 'string' && CLOCK.test(value) ? null : 'not_a_clock_time';
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'not_a_number';
  if (spec.kind === 'int' && !Number.isInteger(value)) return 'not_an_integer';
  if (spec.min !== undefined && value < spec.min) return 'too_small';
  if (spec.max !== undefined && value > spec.max) return 'too_large';
  return null;
}

/** Stored overrides on top of the defaults. Invalid or unknown stored values fall back. */
export function effectiveSettings(stored: Record<string, unknown>): EffectiveSettings {
  const result: Record<string, number | string> = {};
  for (const key of SETTING_KEYS) {
    const value = stored[key];
    result[key] =
      value !== undefined && settingProblem(key, value) === null
        ? (value as number | string)
        : SETTING_SPECS[key].default;
  }
  return result as EffectiveSettings;
}

/** The two status thresholds must not cross: red below must be under green from. */
export function thresholdsProblem(settings: EffectiveSettings): string | null {
  return settings.status_red_below < settings.status_green_from ? null : 'thresholds_cross';
}
