// The Mpho and Bona adventure NG-b (docs/specs/nuggets.md NG-10, NG-11, NG-20, NG-21) on a 360 px
// phone: the chapter on the Nuggets list, its map of 15 levels with the stars kept on this phone,
// a level opening once the one before it is tried whatever its stars (NG-5), the Build it bonus,
// a level's page with its place on the map, and the level's world in the code editor.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const MAP = '/nuggets/adventure/waterhole/';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-board-care-done', '1'));
});

async function fits(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
}

test('the chapter is on the Nuggets list, its levels only on its map', async ({ page }) => {
  await page.goto('/nuggets/');
  const chapters = page.getByTestId('chapters-list');
  await expect(chapters.getByRole('link', { name: 'The waterhole' })).toBeVisible();
  await expect(chapters).toContainText('15 levels');
  await expect(
    page.getByTestId('nuggets-list').getByRole('link', { name: 'First steps' })
  ).toHaveCount(0);
  await chapters.getByRole('link', { name: 'The waterhole' }).click();
  await expect(page).toHaveURL(new RegExp(`${MAP}$`));
});

test('the map: level 1 first, a level opens once the one before is tried (NG-5)', async ({
  page
}) => {
  await page.goto(MAP);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The waterhole');
  const levels = page.getByTestId('chapter-map').locator('[data-level]');
  await expect(levels).toHaveCount(15);
  await expect(levels.nth(0)).toHaveAttribute('data-state', 'current');
  await expect(levels.nth(1)).toHaveAttribute('data-state', 'locked');
  await expect(levels.nth(1)).toContainText('Opens once you have tried level 1');
  await expect(levels.nth(1).getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Mpho the rhino' })).toBeVisible();
  await expect(page.getByTestId('chapter-build').getByRole('link')).toHaveAttribute(
    'href',
    '/lessons/p1-crank-01/'
  );
  await fits(page);
  await page.screenshot({ path: 'test-results/adventure-map-360.png', fullPage: true });

  // Level 1 tried once and failed (no stars): level 2 opens anyway. Level 2 done with two stars.
  await page.evaluate(() =>
    localStorage.setItem(
      'rfa-nuggets',
      JSON.stringify({
        'first-steps': { tries: 1, works: false, short: false, maps: [], best: null },
        'stop-at-the-water': {
          tries: 3,
          works: true,
          short: true,
          maps: ['stop-at-the-water'],
          best: 8
        }
      })
    )
  );
  await page.reload();
  await expect(levels.nth(0)).toHaveAttribute('data-state', 'current');
  await expect(levels.nth(1)).toHaveAttribute('data-state', 'done');
  await expect(levels.nth(1)).toContainText('★★☆');
  await expect(levels.nth(2)).toHaveAttribute('data-state', 'open');
  await expect(levels.nth(3)).toHaveAttribute('data-state', 'locked');
  await fits(page);
});

test('a level: its place on the map, the next level and its world in the editor', async ({
  page
}) => {
  await page.goto('/nuggets/first-turn/');
  await expect(page.getByTestId('nugget-band')).toHaveText('The waterhole · Level 4 of 15');
  await expect(page.getByTestId('nugget-map')).toHaveAttribute('href', MAP);
  await expect(page.getByTestId('nugget-next')).toHaveAttribute('href', '/nuggets/turn-left/');
  await fits(page);
  await page.getByTestId('nugget-start').click();
  const panel = page.getByTestId('nugget-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('20 blocks or fewer');
  await expect(panel.getByTestId('nugget-map')).toHaveCount(2);
});
