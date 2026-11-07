import { describe, expect, it } from 'vitest';
import { BRAND } from '@/lib/brand';
import { id } from '@/lib/i18n/id';
import { contrast, loadTokens } from '../helpers/tokens';

describe('BRAND constants mirror tokens.css', () => {
  const tokens = loadTokens();

  it('primary is the company green and its foreground matches the light scheme', () => {
    expect(BRAND.primary).toBe('#17a57f');
    expect(tokens.get('primary')?.light).toBe(BRAND.primary);
    expect(tokens.get('primary-foreground')?.light).toBe(BRAND.primaryForeground);
  });

  it('text on the green reaches AA (white on the company green would not)', () => {
    expect(contrast(BRAND.primaryForeground, BRAND.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', BRAND.primary)).toBeLessThan(4.5);
  });

  it('background matches in both schemes (browser theme color)', () => {
    expect(tokens.get('background')?.light).toBe(BRAND.backgroundLight);
    expect(tokens.get('background')?.dark).toBe(BRAND.backgroundDark);
  });
});

describe('the product name is written once', () => {
  it('is Tractivity with the Regenesis subtitle, everywhere the app says its name', () => {
    expect(BRAND.name).toBe('Tractivity');
    expect(BRAND.subtitle).toBe('Regenesis Retail Productivity Tracker');
    expect(id.app.name).toBe(BRAND.name);
    expect(id.app.shortName).toBe(BRAND.name);
    expect(id.app.tagline).toBe(BRAND.subtitle);
    expect(id.app.description).toContain(BRAND.name);
  });
});
