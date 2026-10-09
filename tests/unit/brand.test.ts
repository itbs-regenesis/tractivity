import { describe, expect, it } from 'vitest';
import { BRAND } from '@/lib/brand';
import { loadTokens } from '../helpers/tokens';

describe('BRAND constants mirror tokens.css', () => {
  const tokens = loadTokens();

  it('primary and its foreground match the light scheme', () => {
    expect(tokens.get('primary')?.light).toBe(BRAND.primary);
    expect(tokens.get('primary-foreground')?.light).toBe(BRAND.primaryForeground);
  });

  it('background matches in both schemes (browser theme color)', () => {
    expect(tokens.get('background')?.light).toBe(BRAND.backgroundLight);
    expect(tokens.get('background')?.dark).toBe(BRAND.backgroundDark);
  });
});
