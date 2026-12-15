// Try it on a Machines topic (machines spec §14, TI-1, TI-4 to TI-7), on a 360 px phone.
import { expect, test } from '@playwright/test';

test.describe('Try it (machines TI-a2)', () => {
  test('predict first, then the gear train runs and shows its numbers', async ({ page }) => {
    await page.goto('/machines/gear-train/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await expect(section.getByRole('img', { name: 'The machine: Gear train' })).toBeVisible();
    // Predict before Start (TI-5).
    await expect(section.getByText('Will the last wheel turn the same way')).toBeVisible();
    await expect(section.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
    await section.getByRole('button', { name: 'Opposite way' }).click();
    await expect(section.getByRole('status').first()).toContainText(
      'You were right: Opposite way.'
    );
    await expect(section.getByRole('button', { name: 'Pause' })).toBeVisible();
    // Grades 4–7 by default: whole numbers.
    await expect(section.getByText('Last part (turns a minute)', { exact: true })).toBeVisible();
    await expect(
      section.getByText('The first part turns 3 times for one turn of the last.')
    ).toBeVisible();
    // A third gear makes it turn the same way.
    await section.getByRole('slider', { name: /Teeth on gear 3/ }).fill('20');
    await expect(section.locator('dl')).toContainText('yes');
    // The screen reader hears that it moves.
    await expect(section.locator('[aria-live="polite"]')).toContainText('Moving');
    // No sideways scrolling on the phone.
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('Junior shows one big slider and no numbers; a wrong guess says why to watch', async ({
    page
  }) => {
    await page.addInitScript(() => window.localStorage.setItem('rfa-tryit-level', 'junior'));
    await page.goto('/machines/gear-train/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await expect(section.getByRole('button', { name: 'Hear the question' })).toBeVisible();
    await section.getByRole('button', { name: 'Same way' }).click();
    await expect(section.getByText('Not this time. The answer is: Opposite way.')).toBeVisible();
    await expect(section.getByRole('slider')).toHaveCount(1);
    await expect(section.locator('dl')).toHaveCount(0);
  });

  test('Grades 8 and up save the crank and slider as CSV', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('rfa-tryit-level', 'senior'));
    await page.goto('/machines/crank/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: 'Start the machine on screen: Crank and slider' })
      .click();
    await section.getByRole('button', { name: 'Longer' }).click();
    await expect(section.getByText('You were right: Longer.')).toBeVisible();
    await expect(section.getByRole('img', { name: /^Graph of Slider distance/ })).toBeVisible();
    await page.waitForTimeout(600);
    const download = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Save as CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('try-it-crank-slider.csv');
    const csv = await file.createReadStream().then(async (stream) => {
      let text = '';
      for await (const chunk of stream) text += String(chunk);
      return text;
    });
    expect(csv.split('\n')[0]).toContain('seconds,Slider distance from the crank (mm)');
    expect(csv.split('\n').length).toBeGreaterThan(3);
    // Speed arrows on the moving parts (TI-4).
    await expect(section.locator('line.arrow')).toHaveCount(0);
    await section.getByRole('checkbox', { name: 'Show speed arrows' }).check();
    await expect(section.locator('line.arrow').first()).toBeAttached();
  });

  test('a lesson opens the machines of the topics it uses (TI-1)', async ({ page }) => {
    await page.goto('/lessons/p1-gear-01/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: /^Start the machine on screen/ })
      .first()
      .click();
    await expect(section.getByRole('img', { name: /^The machine:/ })).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a linkage that can’t be joined up says it locks', async ({ page }) => {
    await page.goto('/machines/linkage/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await section.getByRole('button', { name: 'No' }).click();
    // The change was a crank of 90 mm: it rocks instead of turning.
    await expect(section.getByText('rocks back and forth')).toBeVisible();
    // A fixed bar as long as the other three together.
    await section.getByRole('slider', { name: /Joining bar length/ }).fill('40');
    await section.getByRole('slider', { name: /Rocker length/ }).fill('30');
    await section.getByRole('slider', { name: /Crank length/ }).fill('15');
    await section.getByRole('slider', { name: /Fixed bar length/ }).fill('160');
    await expect(section.getByRole('alert')).toContainText('This linkage locks');
    await expect(section.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  });
});
