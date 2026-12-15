import { expect, test } from './fixtures';

// The lab's first view and a lesson's view lock on a 360 px phone (electronics lab EL-16, EL-f2).
test.describe('The lab opens in Breakout; a lesson can lock the view (EL-f2)', () => {
  test('with no view picked yet, the lab opens in the breakout view', async ({ page }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section.getByRole('button', { name: 'Breakout' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(section.getByRole('img', { name: 'Breakout' })).toBeVisible();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toHaveCount(0);
  });

  test('a lesson locked to the breadboard keeps it there and hides the switch', async ({
    page
  }) => {
    // The learner last used the diagram view: the lesson's lock wins.
    await page.addInitScript(() => localStorage.setItem('rfa-lab-view', 'diagram'));
    await page.goto('/lessons/p2-lab-01/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toBeVisible();
    await expect(section).toContainText('This lesson keeps the lab in the Breadboard view.');
    await expect(section.getByRole('group', { name: 'View' })).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Circuit diagram' })).toHaveCount(0);
  });
});
