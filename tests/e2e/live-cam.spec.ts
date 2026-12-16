// The phone camera's page (LS-5b; docs/specs/live-sessions.md FR-6): no sign-in; the code comes
// after `#`, leaves the address at once, and goes to the session service once. The session
// service and the media server are faked; the database checks every rule (packages/db
// live-cams tests).
import { expect, test } from './fixtures';

const CODE = 'cd'.repeat(32);

test('a used or expired code says to ask for a new one, and the code leaves the address', async ({
  page
}) => {
  const sent: unknown[] = [];
  await page.route('**/live/api/cam', async (route) => {
    sent.push({
      body: route.request().postDataJSON(),
      auth: route.request().headers()['authorization'] ?? null
    });
    return route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'This code has expired. Ask for a new one.' })
    });
  });
  await page.goto(`/live/cam/#c=${CODE}`);
  await expect(page.getByRole('heading', { name: 'Phone camera' })).toBeVisible();
  await expect(page).toHaveURL(/\/live\/cam\/$/);
  await page.getByRole('button', { name: 'Start camera' }).click();
  await expect(
    page.getByText('This code has expired or was used already.', { exact: false })
  ).toBeVisible();
  expect(sent).toEqual([{ body: { code: CODE }, auth: null }]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('without a code the page says how to open it', async ({ page }) => {
  await page.goto('/live/cam/');
  await expect(
    page.getByText("Open this page by scanning the QR code in the coach's studio.")
  ).toBeVisible();
});
