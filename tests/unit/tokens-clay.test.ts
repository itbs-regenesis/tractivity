import { describe, expect, it } from 'vitest';
import { CLAY_TOKENS, loadClayTokens } from '../helpers/tokens';

describe('clay shadow tokens', () => {
  const tokens = loadClayTokens();

  for (const name of CLAY_TOKENS) {
    it(`--${name} exists in the light theme and in both dark blocks`, () => {
      const value = tokens.get(name);
      expect(value?.light, 'light').toBeTruthy();
      expect(value?.system, 'dark by system choice').toBeTruthy();
      expect(value?.dark, 'dark forced').toBeTruthy();
    });

    it(`--${name} is the same in the system dark block and the forced dark block`, () => {
      const value = tokens.get(name);
      expect(value?.system).toBe(value?.dark);
    });

    it(`--${name} differs between light and dark (dark uses deeper shadows and a fainter highlight)`, () => {
      const value = tokens.get(name);
      expect(value?.light).not.toBe(value?.dark);
    });

    it(`--${name} is built from blue tinted or white layers, never from pure black shadows in light`, () => {
      // black only appears in the dark theme; the light theme tints shadows blue
      expect(tokens.get(name)?.light).not.toMatch(/rgb\(0 0 0/);
    });
  }
});
