import { expect, test } from './fixtures';

// Show less at first in the electronics lab (guides spec GD-7) on a 360 px phone: a new device
// starts at stage 1 (one view and five parts), Show everything opens the full lab, the guides
// offer only what is visible, and a lesson with the lab raises the device's stage.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
});

test('a new device starts at stage 1, and Show everything opens the full lab', async ({ page }) => {
  await page.goto('/electronics/lab/');
  const tray = page.getByRole('toolbar', { name: 'Parts' });
  await expect(tray.getByRole('button', { name: 'Battery pack' })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'micro:bit' })).toHaveCount(0);
  await expect(tray.getByRole('button', { name: 'Motor driver' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'View', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Parts library' })).toHaveCount(0);

  // How do I… offers only the stage 1 tasks.
  await page.getByRole('button', { name: 'Help' }).click();
  const menu = page.getByRole('region', { name: 'Help' });
  await expect(menu.getByRole('button', { name: 'Add a part' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Connect a wire' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Take a snapshot' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Help' }).click();

  const everything = page.getByRole('button', { name: 'Show everything' });
  await expect(everything).toHaveAttribute('aria-pressed', 'false');
  await everything.click();
  await expect(everything).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'View', exact: true })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'micro:bit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Parts library' })).toBeVisible();

  // Kept on this device.
  await page.reload();
  await expect(page.getByRole('group', { name: 'View', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(
    page.getByRole('region', { name: 'Help' }).getByRole('button', { name: 'Take a snapshot' })
  ).toBeVisible();
});

test('the tour at stage 1 skips the steps for hidden controls', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('rfa-guide-tour:lab'));
  await page.goto('/electronics/lab/');
  const bubble = page.getByTestId('guide-bubble');
  // Six steps, less the library and the views (hidden at stage 1).
  await expect(bubble).toContainText('Step 1 of 4');
});

test('a lesson with the lab raises the stage on this device', async ({ page }) => {
  await page.goto('/lessons/p2-lab-01/');
  const section = page.getByRole('region', { name: 'Try it in the lab' });
  await section.getByRole('button', { name: 'Open the lab here' }).click();
  await expect(section.getByRole('toolbar', { name: 'Parts' })).toBeVisible();
  await page.goto('/electronics/lab/');
  await expect(page.getByRole('group', { name: 'View', exact: true })).toBeVisible();
  // Nothing more to show: no Show everything.
  await expect(page.getByRole('button', { name: 'Show everything' })).toHaveCount(0);
});
