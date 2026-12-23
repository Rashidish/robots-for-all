// Evaluation passes (access and profile AP-10, AP-b6a): a funder opens the private link; the page
// asks the database once, takes the secret out of the address bar and keeps the pass, so every
// page shows the Evaluation marker and the Register free gate stays open. A revoked pass opens
// nothing. The /db/ proxy is faked; migrations 0408 and 0409's tests cover the database's rules.
import { expect, test } from './fixtures';

const TOKEN = 'ab'.repeat(32);
const ENDS = new Date(Date.now() + 20 * 86400_000).toISOString();

const fakeDb = async (page: import('@playwright/test').Page, good: boolean, asked: unknown[]) =>
  page.route('**/db/rest/v1/rpc/open_evaluation_pass', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        good ? [{ holder: 'Naledi Mokoena', organisation: 'Ubuntu Trust', expires_at: ENDS }] : []
      )
    });
  });

test('a pass opens the site read-only with the Evaluation marker', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-try-preview', '1'));
  const asked: unknown[] = [];
  await fakeDb(page, true, asked);
  await page.goto(`/evaluate/#${TOKEN}`);
  await expect(page.getByTestId('evaluate-welcome')).toContainText(
    'Welcome, Naledi Mokoena. Your evaluation pass for Ubuntu Trust is open until'
  );
  expect(asked).toEqual([{ p_token: TOKEN }]);
  // The secret leaves the address bar.
  expect(new URL(page.url()).hash).toBe('');
  const marker = page.getByTestId('evaluation-marker');
  await expect(marker).toContainText('Evaluation: Naledi Mokoena, Ubuntu Trust.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // Past the tries, the lesson opens whole for the pass holder.
  await page.goto('/lessons/');
  const hrefs = await page
    .locator('#for-school a[href^="/lessons/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const lessons = [...new Set(hrefs.filter((h) => /^\/lessons\/[^/]+\/$/.test(h)))];
  await page.goto(lessons[5] ?? '/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('try-gate')).toBeHidden();
  await expect(page.getByTestId('evaluation-marker')).toBeVisible();

  // End evaluation takes the pass off this phone.
  await page.getByRole('button', { name: 'End evaluation' }).click();
  await expect(page.getByTestId('evaluation-marker')).toBeHidden();
  await expect(page.getByTestId('try-gate')).toBeVisible();
});

test('a revoked or ended pass opens nothing', async ({ page }) => {
  const asked: unknown[] = [];
  await fakeDb(page, false, asked);
  await page.goto(`/evaluate/#${TOKEN}`);
  await expect(page.getByTestId('evaluate-refused')).toBeVisible();
  await expect(page.getByTestId('evaluation-marker')).toBeHidden();
  await page.goto('/evaluate/');
  await expect(page.getByTestId('evaluate-none')).toBeVisible();
});

// AP-b6b: the guided tour and the sample report, made-up figures marked Sample, only with a pass.
test('the pass holder takes the guided tour to the sample report', async ({ page }) => {
  await page.goto('/evaluate/tour/');
  await expect(page.getByTestId('evaluate-tour-none')).toBeVisible();
  await expect(page.getByTestId('evaluate-tour-stops')).toBeHidden();
  await page.goto('/evaluate/sample-report/');
  await expect(page.getByTestId('evaluate-sample')).toBeHidden();

  await fakeDb(page, true, []);
  await page.goto(`/evaluate/#${TOKEN}`);
  await page.getByTestId('evaluate-tour').click();
  await expect(page).toHaveURL(/\/evaluate\/tour\/$/);
  const stops = page.getByTestId('evaluate-tour-stops');
  await expect(stops).toBeVisible();
  await expect(stops.getByRole('link', { name: 'Lessons' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await stops.getByRole('link', { name: 'Sample impact report' }).click();
  await expect(page.getByTestId('evaluate-sample-note')).toContainText(
    'Every figure on this page is made up.'
  );
  await expect(page.getByTestId('evaluate-sample')).toContainText(/4\s820/);
  await expect(page.getByTestId('evaluation-marker')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
