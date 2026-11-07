import { describe, expect, it } from 'vitest';
import { contrast, loadTokens, type TokenPair } from '../helpers/tokens';

const tokens = loadTokens();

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
  // green as TEXT is --primary-text; --primary itself is a fill (white on it is only 3.1:1)
  ['primary-text', 'background'],
  ['primary-text', 'card'],
  ['primary-text', 'secondary'],
  ['primary-text', 'muted'],
  ['secondary-foreground', 'background'],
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
        const ratio = contrast((f as TokenPair)[scheme], (b as TokenPair)[scheme]);
        expect(ratio).toBeGreaterThanOrEqual(min);
      });
    }
  }
}

describe('design tokens meet WCAG AA', () => {
  check(TEXT_PAIRS, 4.5);
  check(UI_PAIRS, 3);
});
