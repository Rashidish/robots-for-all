// The Build TB-i1 (docs/specs/the-build.md TB-16, hand-off v1.6 §2b): the special edition's four
// A5 pages with the made-up sample (drafts site only): the cover band, the story, the world with
// the winning run, the results table with the winner marked, and the night back page.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';
import { SPECIAL_SAMPLE } from '../../packages/thebuild/src/sample';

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

// TB-i2a: a special edition opened from the database reads in the flipbook (Page n of 4), the
// text-only view (the results row by row) and the Booklet to print (one A4 sheet: 4 | 1, 2 | 3).
// /db/ is faked.
test.describe('a special edition from the database', () => {
  test.beforeEach(async ({ page }) => {
    const session = JSON.stringify({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: 4102444800,
      userId: 'u1'
    });
    const issue = {
      month: '2027-02',
      special: 1,
      number: null,
      lang: 'en',
      learners: SPECIAL_SAMPLE,
      pictures: {}
    };
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), session);
    await page.route('**/db/**', (route) => {
      const url = new URL(route.request().url());
      const ok = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname.endsWith('/rpc/build_issue')) {
        const asked = route.request().postDataJSON() as { p_special: number };
        return ok(asked.p_special === 1 ? issue : null);
      }
      return ok(url.pathname.includes('/rpc/') ? null : []);
    });
  });

  test('the flipbook turns four pages', async ({ page }) => {
    await page.goto('/build-issue/?month=2027-02&special=1');
    await expect(page.getByRole('article', { name: 'Page 1 of 4: Cover' })).toBeVisible();
    await expect(page.locator('.magazine .page')).toHaveCount(1);
    await page.keyboard.press('End');
    await expect(page.getByRole('article', { name: 'Page 4 of 4: Back page' })).toBeVisible();
    await expect(page.getByText('Page 4 of 4', { exact: false }).first()).toBeAttached();
  });

  test('the text-only view lists the results row by row', async ({ page }) => {
    await page.goto('/build-issue/?month=2027-02&special=1&view=text');
    await expect(
      page.getByRole('heading', { name: 'Page 3 of 4: The run and results' })
    ).toBeVisible();
    await expect(page.getByText(/^1\. Sparks \(Winner\)/)).toBeVisible();
    await expect(page.getByText('Show answers')).toHaveCount(0);
  });

  test('the booklet is one A4 sheet', async ({ page }) => {
    await page.goto('/build-issue/?month=2027-02&special=1&view=booklet');
    await expect(page.locator('.side')).toHaveCount(2);
    const order = await page
      .locator('.side')
      .evaluateAll((sides) =>
        sides.map((s) =>
          [...s.querySelectorAll('article.page')].map((a) =>
            Number(/^Page (\d+)/.exec(a.getAttribute('aria-label') ?? '')?.[1])
          )
        )
      );
    expect(order).toEqual([
      [4, 1],
      [2, 3]
    ]);
  });
});
