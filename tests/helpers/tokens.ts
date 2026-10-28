import { readFileSync } from 'node:fs';

export type TokenPair = { light: string; dark: string };

const COLOR = /--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi;

function colorsIn(block: string): Map<string, string> {
  const colors = new Map<string, string>();
  for (const match of block.matchAll(COLOR)) {
    const [, name, value] = match;
    if (name && value) colors.set(name, value);
  }
  return colors;
}

function blockAfter(source: string, opener: string): string {
  const start = source.indexOf(opener);
  if (start < 0) throw new Error(`tokens.css has no block ${opener}`);
  return source.slice(start, source.indexOf('\n}', start));
}

/**
 * Reads every `--name: #rrggbb` color from src/styles/tokens.css: the light value from the
 * `:root` block and the dark value from the forced `:root[data-theme="dark"]` block. The
 * `prefers-color-scheme` block must carry the same dark values, which is checked as well.
 */
export function loadTokens(): Map<string, TokenPair> {
  const source = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
  const light = colorsIn(blockAfter(source, ':root {'));
  const dark = colorsIn(blockAfter(source, ':root[data-theme="dark"] {'));
  const system = colorsIn(blockAfter(source, ':root:not([data-theme="light"]) {'));
  for (const [name, value] of dark) {
    if (system.get(name) !== value) {
      throw new Error(`--${name} differs between the forced and the system dark theme`);
    }
  }
  const tokens = new Map<string, TokenPair>();
  for (const [name, value] of light)
    tokens.set(name, { light: value, dark: dark.get(name) ?? value });
  return tokens;
}

function channel(hex: string, start: number): number {
  const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

/** WCAG 2 contrast ratio between two #rrggbb colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The clay shadow tokens every theme must define. */
export const CLAY_TOKENS = [
  'clay-raised',
  'clay-raised-hover',
  'clay-pressed',
  'clay-inset',
  'clay-flat',
] as const;

/** Value of a custom property in one block, with white space squeezed so layout does not matter. */
function valueIn(block: string, name: string): string | null {
  const match = new RegExp(`--${name}:s*([^;]+);`).exec(block);
  return match?.[1] ? match[1].replace(/\s+/g, ' ').trim() : null;
}

/** Every clay token as written in the light block, the system dark block and the forced dark block. */
export function loadClayTokens(): Map<
  string,
  { light: string | null; system: string | null; dark: string | null }
> {
  const source = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
  const light = blockAfter(source, ':root {');
  const system = blockAfter(source, ':root:not([data-theme="light"]) {');
  const dark = blockAfter(source, ':root[data-theme="dark"] {');
  return new Map(
    CLAY_TOKENS.map((name) => [
      name,
      { light: valueIn(light, name), system: valueIn(system, name), dark: valueIn(dark, name) },
    ]),
  );
}
