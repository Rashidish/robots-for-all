// Board care BC-a3 (board-care spec BC-2, BC-4): the classroom poster and checklist, and the Junior
// picture version at the top of the Junior Code tile.
import { expect, test } from './fixtures';

test('the poster shows the picture, its seven rules and the checklist; A3 is a choice', async ({
  page
}) => {
  await page.goto('/lessons/p2-care-01/');
  await page.getByTestId('care-poster-link').getByRole('link').click();
  await expect(page).toHaveURL(/\/electronics\/look-after-your-board\/poster\/$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Board care poster and checklist' })
  ).toBeVisible();
  const rules = page.getByTestId('care-poster-rules').locator('li');
  await expect(rules).toHaveCount(7);
  await expect(rules.first()).toHaveText('Static');
  const checklist = page.getByTestId('care-checklist');
  await expect(checklist.getByText('Count the boards out of the box.')).toBeVisible();
  await expect(checklist.getByText('Batteries are out of the packs.')).toBeVisible();
  await page.getByLabel('A3').check();
  await expect(page.getByTestId('care-poster')).toHaveClass(/a3/);
  await expect(page.getByRole('button', { name: 'Print the poster and checklist' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  await page.goto('/electronics/look-after-your-board/');
  await expect(
    page.getByRole('link', { name: 'Print the classroom poster and checklist' })
  ).toBeVisible();
});

test('Junior Code starts with the Board care picture', async ({ page }) => {
  await page.goto('/junior/code/');
  const care = page.getByTestId('junior-care');
  await expect(care.getByText('Look after the board')).toBeVisible();
  await expect(care.getByRole('img')).toHaveAttribute('alt', /hands flat on a table \(1\)/i);
  await expect(care.locator('li')).toHaveText([
    'Hands on the table',
    'Hold the edges',
    'Back in the bag'
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
