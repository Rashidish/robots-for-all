import { expect, test } from './fixtures';

// How-to guides on Try it (guides GD-14, GD-d3) on a 360 px phone: Machine help by the machine's
// name lists its How do I…? tasks, and each step points at the real control.
test('Machine help walks through changing the machine', async ({ page }) => {
  await page.goto('/machines/gear-train/');
  const section = page.getByRole('region', { name: 'Try it on screen' });
  await section.getByRole('button', { name: 'Start the machine on screen' }).click();
  await section.getByRole('button', { name: 'Opposite way' }).click();
  await section.getByRole('button', { name: 'Machine help' }).click();
  const menu = section.getByRole('region', { name: 'Machine help' });
  await expect(
    menu.getByRole('button', { name: 'Start, pause and step the machine' })
  ).toBeVisible();
  await menu.getByRole('button', { name: 'Change the machine' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Slide to change a size');
  await expect(bubble).toContainText('Step 1 of 3');
  // The ringed control stays usable under the guide.
  await section.getByRole('slider', { name: /Teeth on gear 3/ }).fill('20');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Watch the machine change');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('These numbers show what changed');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});

// Before the guess, only the guess's steps show (GD-7): Start appears once the learner has guessed.
test('Guess first: the guide starts at the question', async ({ page }) => {
  await page.goto('/machines/gear-train/');
  const section = page.getByRole('region', { name: 'Try it on screen' });
  await section.getByRole('button', { name: 'Start the machine on screen' }).click();
  await section.getByRole('button', { name: 'Machine help' }).click();
  await section
    .getByRole('region', { name: 'Machine help' })
    .getByRole('button', { name: 'Guess what the machine will do' })
    .click();
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('tap the answer you think is right');
  await expect(bubble).toContainText('Step 1 of 2');
  await bubble.getByRole('button', { name: 'Skip' }).click();
  await expect(bubble).toBeHidden();
});
