import { expect, test } from './fixtures';

// How-to guides in the simulator on /code/ (guides GD-14, GD-d1) on a 360 px phone: Help next to
// the on-screen micro:bit lists its How do I…? tasks, and a step points at the real control.
test('Help by the simulator walks through running a program', async ({ page }) => {
  await page.goto('/code/');
  const sim = page.locator('.sim-area');
  await expect(sim.locator('[data-guide="sim-run"]')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Simulator help' }).click();
  const menu = page.getByRole('region', { name: 'Simulator help' });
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

// The code editor's own guides (guides GD-d2): Help in the editor's top bar.
test('Help in the editor walks from blocks to Python and back', async ({ page }) => {
  await page.goto('/code/');
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const menu = page.getByRole('region', { name: 'Help', exact: true });
  await expect(menu.getByRole('button', { name: 'Put my program on a micro:bit' })).toBeVisible();
  await menu.getByRole('button', { name: 'See my program in Python' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Tap Python to see your program written as text.');
  await page.getByRole('tab', { name: 'Python' }).click();
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('This is the same program in Python.');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Tap Blocks to go back');
  await page.getByRole('tab', { name: 'Blocks' }).click();
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
});
