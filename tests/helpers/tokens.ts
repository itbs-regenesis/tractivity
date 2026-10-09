import { readFileSync } from 'node:fs';

export type TokenPair = { light: string; dark: string };

/** Reads every `--name: light-dark(#rrggbb, #rrggbb)` declaration from src/styles/tokens.css. */
export function loadTokens(): Map<string, TokenPair> {
  const source = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
  const tokens = new Map<string, TokenPair>();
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

/** WCAG 2 contrast ratio between two #rrggbb colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
