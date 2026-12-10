import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORECARD_FIELDS,
  fieldKeyFromLabel,
  scoreScorecard,
  validateScorecard,
} from '@/domain/scorecard';
import { WORK_SHIFTS, workShiftText } from '@/domain/work-shift';

const complete = {
  planogram_sesuai: 'YA',
  header_logo: 'YA',
  hero_eye_level: 'TIDAK',
  price_tag: 'YA',
  tester_tersedia: 'YA',
  stok_lengkap: 'TIDAK',
  ada_promosi: 'YA',
  sales_kompetitor: {
    LRP: '<10 jt',
    BIODERMA: '15-25 jt',
    CETAPHIL: '10-15 jt',
    LABORE: '>40 jt',
    ERHA: '25-40 jt',
  },
};
const photos = { foto_planogram: 1 };

describe('the scorecard of the owner (D126)', () => {
  it('has the questions of the form, in order, all active', () => {
    const keys = DEFAULT_SCORECARD_FIELDS.map((f) => f.key);
    expect(keys).toContain('planogram_sesuai');
    expect(keys).toContain('sales_kompetitor');
    expect(new Set(keys).size).toBe(keys.length);
    const order = DEFAULT_SCORECARD_FIELDS.map((f) => f.sortOrder);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(DEFAULT_SCORECARD_FIELDS.every((f) => f.isActive)).toBe(true);
  });

  it('accepts a complete form', () => {
    expect(validateScorecard(DEFAULT_SCORECARD_FIELDS, complete, photos)).toEqual([]);
  });

  it('asks for every required answer and the planogram photo', () => {
    const issues = validateScorecard(DEFAULT_SCORECARD_FIELDS, {}, {});
    const paths = issues.map((i) => i.path);
    expect(paths).toContain('planogram_sesuai');
    expect(paths).toContain('foto_planogram');
    expect(paths).toContain('ada_promosi');
    expect(paths).toContain('sales_kompetitor');
    expect(paths).not.toContain('catatan_planogram');
    expect(paths).not.toContain('foto_promosi');
  });

  it('refuses a wrong kind of answer and a number out of range', () => {
    const bad = {
      ...complete,
      price_tag: 'MUNGKIN',
      traffic_weekday: -3,
      traffic_weekend: 'banyak',
      catatan_planogram: 'x'.repeat(1001),
    };
    const issues = validateScorecard(DEFAULT_SCORECARD_FIELDS, bad, photos);
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: 'price_tag', message: 'invalid' },
        { path: 'traffic_weekday', message: 'out_of_range' },
        { path: 'traffic_weekend', message: 'invalid' },
        { path: 'catatan_planogram', message: 'too_long' },
      ]),
    );
  });

  it('limits the pictures and rejects questions that do not exist', () => {
    const issues = validateScorecard(
      DEFAULT_SCORECARD_FIELDS,
      { ...complete, rahasia: 'x' },
      { foto_planogram: 2, foto_promosi: 6 },
    );
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: 'foto_planogram', message: 'too_many' },
        { path: 'foto_promosi', message: 'too_many' },
        { path: 'rahasia', message: 'unknown_field' },
      ]),
    );
  });

  it('checks every competitor row and its choice', () => {
    const issues = validateScorecard(
      DEFAULT_SCORECARD_FIELDS,
      { ...complete, sales_kompetitor: { LRP: '1 miliar', ERHA: '>40 jt', SKINTIFIC: '<10 jt' } },
      photos,
    );
    const paths = issues.map((i) => `${i.path}:${i.message}`);
    expect(paths).toContain('sales_kompetitor.LRP:invalid');
    expect(paths).toContain('sales_kompetitor.SKINTIFIC:unknown_field');
    expect(paths).toContain('sales_kompetitor.BIODERMA:required');
  });

  it('scores the yes or no questions: Ya over all answered', () => {
    expect(scoreScorecard(DEFAULT_SCORECARD_FIELDS, complete)).toEqual({
      yes: 5,
      total: 7,
      percent: 71.4,
    });
    expect(scoreScorecard(DEFAULT_SCORECARD_FIELDS, {})).toEqual({
      yes: 0,
      total: 0,
      percent: null,
    });
  });

  it('ignores a question a Manager switched off', () => {
    const fields = DEFAULT_SCORECARD_FIELDS.map((f) =>
      f.key === 'tester_tersedia' ? { ...f, isActive: false } : f,
    );
    const { tester_tersedia: _gone, ...rest } = complete;
    expect(validateScorecard(fields, rest, photos)).toEqual([]);
    expect(scoreScorecard(fields, complete).total).toBe(6);
  });

  it('makes a safe key from a label', () => {
    expect(fieldKeyFromLabel('Apakah ada Ketidaksesuaian Harga?')).toBe(
      'apakah_ada_ketidaksesuaian_harga',
    );
    expect(fieldKeyFromLabel('???')).toBe('pertanyaan');
    expect(fieldKeyFromLabel('A?!')).toBe('pertanyaan');
  });
});

describe('work shifts (D128)', () => {
  it('has the three shifts with their hours', () => {
    expect(Object.keys(WORK_SHIFTS)).toEqual(['PAGI', 'MIDDLE', 'SIANG']);
    expect(workShiftText('PAGI')).toBe('Pagi (08.00 - 17.00)');
    expect(workShiftText('MIDDLE')).toBe('Middle (11.00 - 20.00)');
    expect(workShiftText('SIANG')).toBe('Siang (14.00 - 22.00)');
    expect(workShiftText(null)).toBe('-');
  });
});
