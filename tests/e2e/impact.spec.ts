import { expect, test, waitForServiceWorker } from './fixtures';

// The public impact page (impact reporting IR-6, spec §7).
test('the impact page explains how we count and opens from the footer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Our impact' }).click();
  await expect(page).toHaveURL(/\/impact\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Our impact' })).toBeVisible();
  // Until the first reviewed snapshot is merged, the page says the figures are coming.
  await expect(page.locator('[data-impact-coming], [data-impact-period]')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'How we count' })).toBeVisible();
  await expect(page.getByText(/fewer than 10/).first()).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the impact page works offline', async ({ page, context }) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.goto('/impact/');
  await expect(page.getByRole('heading', { level: 1, name: 'Our impact' })).toBeVisible();
  await context.setOffline(false);
});
