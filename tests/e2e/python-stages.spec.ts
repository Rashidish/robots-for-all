// The Python pathway's editor modes (python-pathway PY-2) on a 360 px phone: a lesson's starter
// program opened with stage 1 shows the Python beside the blocks; stage 2 types Python with the
// blocks kept as a picture; stages 3 and 4 are Python only.
import { expect, test, type Page } from '@playwright/test';

async function openAt(page: Page, stage: number) {
  await page.goto('/lessons/p2-art-01/');
  const href = await page
    .getByRole('link', { name: 'Open the starter program in the code editor' })
    .getAttribute('href');
  // Pen art's link carries its robot world; the stage comes last, as a Python lesson's link would.
  await page.goto(`${href ?? ''}&stage=${stage}`);
  await expect(page.locator('.blocklySvg').first()).toBeAttached();
}

test('stage 1 (Read): the blocks and the Python they make, together', async ({ page }) => {
  await openAt(page, 1);
  await expect(page.getByText(/stage 1 \(Read\)/)).toBeVisible();
  await expect(page.locator('#panel-blocks')).toBeVisible();
  await expect(page.locator('#panel-python pre')).toContainText('from microbit import');
  await expect(page.getByRole('button', { name: 'Edit as Python' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/python-stage-1-360.png' });
});

test('stage 2 (Edit): typed Python, the blocks only a picture', async ({ page }) => {
  await openAt(page, 2);
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toBeVisible();
  await expect(code).toHaveValue(/from microbit import/);
  await expect(page.getByRole('button', { name: 'Back to blocks' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Blocks' }).click();
  await expect(page.getByText('These blocks show the program you started from.')).toBeVisible();
  // Still typed Python: going to the blocks didn't switch it back.
  await page.getByRole('tab', { name: 'Python' }).click();
  await expect(code).toBeVisible();
});

test('stage 3 (Write): Python only, kept when the program is opened again', async ({ page }) => {
  await openAt(page, 3);
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  await expect(page.getByLabel('Your MicroPython program')).toBeVisible();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText(/stage 3 \(Write\)/)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
