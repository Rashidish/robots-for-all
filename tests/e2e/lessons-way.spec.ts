import { expect, test } from './fixtures';

// Learn your way on a 360 px phone (docs/specs/learn-your-way.md LW-1, LW-2, LW-4, LW-6, acceptance
// 1 and 3): For School and For You side by side, each with its line; choosing For You shows the
// lessons by level with time, cost and what you need, never a grade or CAPS; the switch and the
// choice survive a reload.
test('For School and For You lead into the same lessons', async ({ page }) => {
  await page.goto('/lessons/');
  const school = page.getByTestId('way-school');
  const you = page.getByTestId('way-you');
  await expect(school).toContainText('By grade, with CAPS');
  await expect(you).toContainText('By level, interest and time, at your own pace');
  const [a, b] = await Promise.all([school.boundingBox(), you.boundingBox()]);
  expect(a?.y).toBe(b?.y);
  // Before a choice the page reads as before: the lessons by grade, with filters.
  await expect(page.locator('[data-lesson]').first()).toBeVisible();
  await expect(page.getByTestId('for-you')).toBeHidden();

  await you.click();
  const forYou = page.getByTestId('for-you');
  await expect(forYou).toBeVisible();
  await expect(page.locator('#for-school')).toBeHidden();
  await expect(forYou.getByRole('heading', { name: 'Explorer', level: 2 })).toBeVisible();
  const card = forYou.locator('[data-you-lesson="p2-motor-01"]');
  await expect(card).toContainText('A micro:bit and a motor board');
  await expect(card).not.toContainText('Grade');
  await expect(forYou).not.toContainText('CAPS');
  await expect(you).toHaveAttribute('aria-current', 'true');
  // The way line hides once chosen: the buttons become a two-part switch.
  await expect(you.getByText('By level, interest and time, at your own pace')).toBeHidden();

  await page.reload();
  await expect(page.getByTestId('for-you')).toBeVisible();
  await school.click();
  await expect(page.locator('[data-lesson]').first()).toBeVisible();
  await expect(page.getByTestId('for-you')).toBeHidden();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
