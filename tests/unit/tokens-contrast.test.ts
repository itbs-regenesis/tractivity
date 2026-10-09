import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Pair = { light: string; dark: string };

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

function parseTokens(source: string): Map<string, Pair> {
  const tokens = new Map<string, Pair>();
  const re = /--([a-z-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi;
  for (const match of source.matchAll(re)) {
    const [, name, light, dark] = match;
    if (name && light && dark) tokens.set(name, { light, dark });
  }
  return tokens;
}

function channel(hex: string, start: number): number {
  const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const tokens = parseTokens(css);

// [foreground, background] pairs that carry text: WCAG AA needs 4.5:1
const TEXT_PAIRS: Array<[string, string]> = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'card'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'danger'],
  ['primary', 'background'],
  ['primary', 'card'],
  ['warm', 'background'],
  ['warm', 'warm-soft'],
  ['success', 'background'],
  ['success', 'success-soft'],
  ['warning', 'background'],
  ['warning', 'warning-soft'],
  ['danger', 'background'],
  ['danger', 'danger-soft'],
  ['info', 'background'],
  ['info', 'info-soft'],
];

// Component boundaries and focus rings: WCAG 1.4.11 needs 3:1
const UI_PAIRS: Array<[string, string]> = [
  ['input', 'background'],
  ['input', 'card'],
  ['ring', 'background'],
  ['ring', 'card'],
];

function check(pairs: Array<[string, string]>, min: number) {
  for (const scheme of ['light', 'dark'] as const) {
    for (const [fg, bg] of pairs) {
      it(`${scheme}: ${fg} on ${bg} is at least ${min}:1`, () => {
        const f = tokens.get(fg);
        const b = tokens.get(bg);
        expect(f, `token --${fg} missing from tokens.css`).toBeDefined();
        expect(b, `token --${bg} missing from tokens.css`).toBeDefined();
        const ratio = contrast((f as Pair)[scheme], (b as Pair)[scheme]);
        expect(ratio).toBeGreaterThanOrEqual(min);
      });
    }
  }
}

describe('design tokens meet WCAG AA', () => {
  check(TEXT_PAIRS, 4.5);
  check(UI_PAIRS, 3);
});
