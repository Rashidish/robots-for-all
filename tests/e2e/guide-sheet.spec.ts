import { expect, test } from './fixtures';

// The lab's how-to guides on one printable page (guides spec GD-9) on a 360 px phone: the
// wordless picture with numbered controls, the key, each guide's steps naming the numbers; a link
// from the lab's Help and the teacher guide on a lab lesson; prints counted like every sheet.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rfa-lab-everything', '1');
    // The tour already seen (packages/ui tourKey), so Help is free to open.
    localStorage.setItem('rfa-guide-tour:lab', '1');
  });
});

test('the cheat sheet shows the numbered picture, the key and every guide', async ({ page }) => {
  await page.goto('/guides/lab/print/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Electronics lab');
  const picture = page.getByTestId('guide-sheet-picture');
  await expect(picture).toBeVisible();
  // Numbers only in the picture: every text in it is a number.
  const texts = await picture.locator('text').allTextContents();
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.every((t) => /^\d+$/.test(t.trim()))).toBe(true);
  const key = page.getByTestId('guide-sheet-key').locator('li');
  await expect(key).toHaveCount(texts.length);
  const guides = page.getByTestId('guide-sheet-guide');
  expect(await guides.count()).toBeGreaterThan(1);
  await expect(guides.first()).toContainText('Find your way round the lab');
  await expect(guides.first()).toContainText('Control 1:');
  await expect(page.getByRole('button', { name: 'Print the cheat sheet' })).toBeVisible();
  // Nothing wider than the phone.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the lab Help links to the cheat sheet, and a lab lesson has the teacher guide', async ({
  page
}) => {
  await page.goto('/electronics/lab/');
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('link', { name: 'Print the guides' }).click();
  await expect(page).toHaveURL(/\/guides\/lab\/print\/$/);

  await page.goto('/lessons/p2-lab-02/');
  const teacher = page.getByTestId('lesson-guide-sheet');
  await expect(teacher).toContainText('Teacher guide:');
  await teacher.getByRole('link').click();
  await expect(page).toHaveURL(/\/guides\/lab\/print\/$/);
});
