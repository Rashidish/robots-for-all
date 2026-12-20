// The Build TB-i1 (docs/specs/the-build.md TB-16, hand-off v1.6 §2b): the special edition's four
// A5 pages with the made-up sample (drafts site only): the cover band, the story, the world with
// the winning run, the results table with the winner marked, and the night back page.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('the special sample shows four pages, fitting a 360 px phone', async ({ page }) => {
  await page.goto('/build/special-sample/');
  await expect(page.locator('.magazine .page')).toHaveCount(4);
  for (const [n, name] of [
    [1, 'Cover'],
    [2, 'The story'],
    [3, 'The run and results'],
    [4, 'Back page']
  ] as const)
    await expect(page.getByRole('article', { name: `Page ${n} of 4: ${name}` })).toBeVisible();
  await expect(page.locator('.magazine').getByRole('heading', { level: 1 })).toHaveText(
    'Sparks win the final'
  );
  await expect(page.locator('.special-band')).toContainText('Rhino Patrol Final');
  // The results table: one winner, marked in words as well as colour.
  const results = page.locator('table.results');
  await expect(results.locator('tr.winner')).toHaveCount(1);
  await expect(results.locator('tr.winner')).toContainText('Winner');
  await expect(results).toContainText('Learner from Sample Primary');
  // The winning run is drawn over the world.
  await expect(page.locator('svg.trail polyline')).toHaveCount(1);
  for (const href of await page
    .locator('.magazine a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))
    expect(href).toMatch(/^\/(?![/\\])/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const axe = await new AxeBuilder({ page })
      .include('.magazine')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});
