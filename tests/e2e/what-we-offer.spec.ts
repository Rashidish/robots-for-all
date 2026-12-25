import { expect, test } from '@playwright/test';

// What we offer (outcome packages OP-a2): the foundation page links to it; it names the five
// outcome packages and the three ways to start, says learning stays free, shows no prices, marks
// the cyber package as planned, and sends people to the pilot page.
test('the foundation page opens What we offer, with packages and no prices', async ({ page }) => {
  await page.goto('/for-foundations/');
  await page.getByRole('link', { name: 'What we offer' }).click();
  await expect(page).toHaveURL(/\/what-we-offer\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outcomes, not features');
  await expect(page.getByRole('heading', { name: 'Learning is always free' })).toBeVisible();
  const packages = page.getByRole('region', { name: 'Packages' });
  for (const name of [
    'A cyber-safe school in one term',
    'Robotics club in a term',
    'Teachers ready for Coding and Robotics',
    'Funder-ready programme',
    'Science fair season'
  ]) {
    await expect(packages.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(packages.getByText('Planned', { exact: true })).toHaveCount(1);
  const tiers = page.getByRole('region', { name: 'Three ways to start' });
  for (const name of ['Starter', 'Programme', 'Events'])
    await expect(tiers.getByText(name, { exact: true })).toBeVisible();
  // No prices anywhere (outcome packages §2.3).
  await expect(page.locator('main')).not.toContainText(/\bR\s?\d|rand|per learner|price/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('link', { name: 'Be a 2027 pilot' }).click();
  await expect(page).toHaveURL(/\/pilot\/$/);
});
