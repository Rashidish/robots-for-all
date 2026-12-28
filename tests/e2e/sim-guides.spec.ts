import { expect, test, openMore, openWorld } from './fixtures';

// How-to guides in the simulator on /code/ (guides GD-14, GD-d1) on a 360 px phone: Help next to
// the on-screen micro:bit lists its How do I…? tasks, and a step points at the real control.
test('Help by the simulator walks through running a program', async ({ page }) => {
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  // The simulator loads with the robot world panel (code editor redesign CE-8); Help is in More.
  await openWorld(page);
  await (await openMore(page)).getByRole('button', { name: 'Simulator help' }).click();
  const menu = page.getByRole('region', { name: 'Simulator help' });
  await expect(menu.getByRole('button', { name: 'Shake or tilt the micro:bit' })).toBeVisible();
  await menu.getByRole('button', { name: 'Run my program' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Press Run to start your program');
  await expect(bubble).toContainText('Step 1 of 3');
  // The ringed control stays usable: Run again starts the program under the guide.
  await page.getByTestId('run-again').click();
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
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await (await openMore(page)).getByRole('button', { name: 'Help', exact: true }).click();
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

// The simulator's first-time tour (guides GD-d1b): it starts at the learner's first tap in the
// simulator on the first visit (not on its own seconds after the page), Skip is remembered on
// this device only, and Help can show it again.
test.describe('the on-screen micro:bit tour', () => {
  test.use({ simTourSeen: false });

  test('starts once, is remembered when skipped and replays from Help', async ({ page }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    const bubble = page.getByTestId('guide-bubble');
    const screen = page.locator('.sim-area [data-guide="sim-screen"]');
    await openWorld(page);
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await expect(bubble).toBeHidden();
    await screen.click();
    await expect(bubble).toContainText('It runs your program just like a real one');
    await expect(bubble).toContainText('Step 1 of 5');
    await bubble.getByRole('button', { name: 'Next' }).click();
    await expect(bubble).toContainText('Tap Run to start your program');
    await bubble.getByRole('button', { name: 'Skip' }).click();
    await expect(bubble).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('rfa-guide-tour:sim'))).toBe('1');

    await page.reload();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await openWorld(page);
    await page.locator('.sim-area [data-guide="sim-screen"]').click();
    await expect(bubble).toBeHidden();
    await (await openMore(page)).getByRole('button', { name: 'Simulator help' }).click();
    await page
      .getByRole('region', { name: 'Simulator help' })
      .getByRole('button', { name: 'Show me round again' })
      .click();
    await expect(bubble).toContainText('Step 1 of 5');
  });
});
