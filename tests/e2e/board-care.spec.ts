// Board care first (board-care spec BC-3, step BC-a2): coding, lab and hardware lessons open only
// after Board care, done on this device; an adult can pass a three-question check instead.
import { expect, test } from './fixtures';

test.use({ boardCareDone: false });

test('a coding lesson sends a new learner to Board care first, then opens', async ({ page }) => {
  await page.goto('/lessons/p2-mcu-01/');
  const gate = page.getByTestId('care-gate');
  await expect(gate.getByRole('heading', { name: 'Do Board care first' })).toBeVisible();
  await expect(page.locator('.lesson-body')).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Open the starter program in the code editor' })
  ).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  await gate.getByRole('link', { name: 'Board care' }).click();
  await expect(page).toHaveURL(/\/lessons\/p2-care-01\/$/);
  await expect(page.getByTestId('care-gate')).toBeHidden();
  await page.getByRole('button', { name: "I've finished Board care" }).click();
  await expect(page.getByText('Saved. Coding, lab and hardware lessons now open.')).toBeVisible();

  await page.goto('/lessons/p2-mcu-01/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('care-gate')).toBeHidden();
});

test('an adult opens a lab lesson with the three-question check', async ({ page }) => {
  await page.goto('/lessons/p2-lab-01/');
  const gate = page.getByTestId('care-gate');
  await expect(gate).toBeVisible();
  await gate.getByText("Adults: I've done this before").click();
  await gate.getByLabel('Rub it on your jersey').check();
  await gate.getByLabel('By the edges').check();
  await gate.getByLabel('A short circuit').check();
  await gate.getByRole('button', { name: 'Check my answers' }).click();
  await expect(gate.getByRole('status')).toHaveText(
    'Not quite. Do the Board care lesson, then try again.'
  );
  await expect(page.locator('.lesson-body')).toBeHidden();

  await gate.getByLabel('Touch something metal').check();
  await gate.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('care-gate')).toBeHidden();
});

test('Phase 1 lessons and Board care itself never show the gate', async ({ page }) => {
  await page.goto('/lessons/p1-crank-01/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('care-gate')).toHaveCount(0);
  await page.goto('/lessons/p2-care-01/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('care-gate')).toHaveCount(0);
});
