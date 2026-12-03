// The privacy page, rewritten for accounts (M5 spec §7.1; lawyer review pack, test plan B94).
import { expect, test } from './fixtures';

test('the privacy page says what accounts keep, where, for how long, and who to ask', async ({
  page
}) => {
  await page.goto('/privacy/');
  for (const heading of [
    'If you have an account',
    'Counting who we reach',
    'The AI helper',
    'Voices in Junior stories',
    'Where it is kept',
    'How long we keep it',
    'Your rights'
  ])
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
  await expect(page.getByText('There are no accounts')).toHaveCount(0);
  await expect(page.getByText(/Frankfurt, Germany, outside South Africa/)).toBeVisible();
  // Until the owner names the Information Officer (accounts stay off until then).
  await expect(page.getByText(/Information Officer's contact details will be added/)).toBeVisible();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 360);
});
