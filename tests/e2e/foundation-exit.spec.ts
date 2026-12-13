// After a foundation's agreement ends (foundations FO-45d, migration 0194): the parent opens the
// emailed one-time link and keeps the child's profile. The link can only keep; a used or broken
// link says so. /db/ is faked here.
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const TOKEN = 'a'.repeat(64);

test.describe('keep a profile after a foundation leaves (FO-45d)', () => {
  test('the link shows the child and the foundation, and keeps the profile', async ({ page }) => {
    const asked: string[] = [];
    await page.route('**/db/rest/v1/rpc/foundation_exit_by_token', (route) => {
      asked.push(JSON.stringify(route.request().postDataJSON()));
      return route.fulfill(
        json([{ nickname: 'Thandi R', foundation_name: 'Ubuntu Trust', decide_by: '2027-02-10' }])
      );
    });
    await page.route('**/db/rest/v1/rpc/keep_foundation_exit_by_token', (route) =>
      route.fulfill(json(true))
    );
    await page.goto(`/choose/#${TOKEN}`);
    await expect(page.getByText(/agreement with Ubuntu Trust has ended/)).toBeVisible();
    // The secret leaves the address bar at once.
    expect(new URL(page.url()).hash).toBe('');
    await page.getByRole('button', { name: /Keep Thandi R/ }).click();
    await expect(page.getByRole('status')).toContainText('The profile is kept');
    expect(asked).toEqual([JSON.stringify({ p_token: TOKEN })]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a broken or used link asks the parent to sign in instead', async ({ page }) => {
    let called = false;
    await page.route('**/db/rest/v1/rpc/foundation_exit_by_token', (route) => {
      called = true;
      return route.fulfill(json([]));
    });
    await page.goto('/choose/#not-a-token');
    await expect(page.getByRole('alert')).toContainText('used or has expired');
    expect(called).toBe(false);
    await page.goto(`/choose/#${TOKEN}`);
    await expect(page.getByRole('alert')).toContainText('used or has expired');
  });
});
