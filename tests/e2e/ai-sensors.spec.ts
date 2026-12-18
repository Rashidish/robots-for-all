// AI Lab sensors (AI-10) and the micro:bit as a sensor (AI-7): the sensor sender opens in the code
// editor, and a browser without WebUSB says what to use. The serial lines and the micro:bit's own
// sums are unit-tested (packages/blocks/src/ai.test.ts); a real micro:bit is a people check (B433).
import { expect, test } from '@playwright/test';

test('the sensors trainer opens the sensor sender in the code editor', async ({ page }) => {
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Teach it with sensors' }).click();
  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('day');
  await trainer.getByRole('button', { name: 'Next' }).click();
  const pad = page.getByTestId('ai-microbit-pad');
  await expect(pad.getByRole('button', { name: 'Connect the micro:bit' })).toBeVisible();
  await pad.getByRole('button', { name: 'Open the sensor sender' }).click();
  await expect(page).toHaveURL(/\/code\/$/);
  await expect(page.locator('.blocklyText', { hasText: 'send the sensor readings' })).toBeVisible();
});

test('the movement trainer can use a micro:bit instead of the phone', async ({ page }) => {
  await page.goto('/ai/move/');
  await page.getByRole('radio', { name: 'A micro:bit by USB' }).check();
  await page.getByTestId('ai-trainer').getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('ai-microbit-pad')).toBeVisible();
  await expect(page.getByTestId('ai-move-pad')).toHaveCount(0);
});

test('without WebUSB, the sensors trainer says which browser to use', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'usb', { get: () => undefined })
  );
  await page.goto('/ai/sensors/');
  await page.getByTestId('ai-trainer').getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toContainText('Use Chrome or Edge');
});
