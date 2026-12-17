// The board in the lab (electronics lab EL-j2b2, ADR-0030): on the drafts site, with a micro:bit in
// the circuit, choose the ESP32 and tap its pins to read which stands for P0, what a pin can do and
// why a pin is best left alone.
import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // These tests use every tool, so the lab shows everything (guides GD-7: a new device starts at stage 1).
    localStorage.setItem('rfa-lab-everything', '1');
    if (!localStorage.getItem('rfa-lab-view')) localStorage.setItem('rfa-lab-view', 'board');
  });
});

test('choose the ESP32 and read its pins', async ({ page }) => {
  await page.goto('/electronics/lab/');
  // No micro:bit in the circuit: no board panel.
  await expect(page.getByTestId('lab-board')).toHaveCount(0);
  await page.getByText('Place by hole name').click();
  await page
    .getByRole('toolbar', { name: 'Parts' })
    .getByRole('button', { name: 'micro:bit', exact: true })
    .click();
  await page.getByRole('textbox', { name: 'Hole' }).fill('a1');
  await page.getByRole('button', { name: 'Place', exact: true }).click();

  const panel = page.getByTestId('lab-board');
  await expect(panel.getByRole('combobox', { name: 'Board' })).toHaveValue('microbit-v2');
  await panel.getByRole('button', { name: 'P0', exact: true }).click();
  await expect(panel.getByText('In the lab, P0 stands for this pin.')).toBeVisible();

  await panel.getByRole('combobox', { name: 'Board' }).selectOption('esp32');
  await expect(panel.getByText('Tap a pin to see what it can do.')).toBeVisible();
  await panel.getByRole('button', { name: 'GPIO25', exact: true }).click();
  await expect(panel.getByText('In the lab, P0 stands for this pin.')).toBeVisible();
  await panel.getByRole('button', { name: 'GPIO0', exact: true }).click();
  await expect(
    panel.getByText(/Use with care: the board reads this pin as it starts up/)
  ).toBeVisible();
  await panel.getByRole('button', { name: 'GPIO34', exact: true }).click();
  await expect(panel.getByText(/this pin can only read/)).toBeVisible();
  await panel.getByRole('button', { name: 'GPIO6', exact: true }).click();
  await expect(panel.getByText(/memory chip uses it/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'GPIO6', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
