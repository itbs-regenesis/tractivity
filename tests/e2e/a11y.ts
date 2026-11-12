import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** WCAG 2.1 A and AA rules, the level the product promises. */
export async function expectNoA11yViolations(page: Page, where: string): Promise<void> {
  // axe reads colours as drawn at that moment: a card still fading in would look paler than it is
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .every(
            (a) =>
              a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
          ),
      undefined,
      { timeout: 3000 },
    )
    .catch(() => undefined);
  // The name "Tractivity" is a logotype in the brand green #17a57f on both themes (D131). WCAG 1.4.3
  // exempts text that is part of a logo from the contrast rule, so only that element is left out;
  // every other green text uses --primary-text and is checked.
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('[data-brand-wordmark]')
    .analyze();
  const summary = result.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join('\n    ')}`,
  );
  expect(summary, `accessibility problems on ${where}`).toEqual([]);
}
