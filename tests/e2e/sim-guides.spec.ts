import { expect, test } from './fixtures';

// How-to guides in the simulator on /code/ (guides GD-14, GD-d1) on a 360 px phone: Help next to
// the on-screen micro:bit lists its How do I…? tasks, and a step points at the real control.
test('Help by the simulator walks through running a program', async ({ page }) => {
  await page.goto('/code/');
  const sim = page.locator('.sim-area');
  await expect(sim.locator('[data-guide="sim-run"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('.sim-help').getByRole('button', { name: 'Help' }).click();
  const menu = page.getByRole('region', { name: 'Help' });
  await expect(menu.getByRole('button', { name: 'Shake or tilt the micro:bit' })).toBeVisible();
  await menu.getByRole('button', { name: 'Run my program' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Press Run to start your program');
  await expect(bubble).toContainText('Step 1 of 3');
  // The ringed control stays usable: Run starts the program under the guide.
  await sim.getByRole('button', { name: 'Run', exact: true }).click();
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Watch the micro:bit here');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Press Stop to end it');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
});
