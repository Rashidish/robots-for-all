// The Build TB-e1 (docs/specs/the-build.md TB-13, TB-19): the Booklet to print (the eight A5
// pages imposed two to a side on A4 landscape: 8 | 1, 2 | 7, 6 | 3, 4 | 5), the pages in reading
// order, colour or black and white, and the How to print and fold sheet. /db/ is faked.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';
import { SAMPLE } from '../../packages/thebuild/src/sample';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const ISSUE = {
  month: '2027-02',
  special: 0,
  number: 1,
  lang: 'en',
  learners: SAMPLE,
  pictures: {}
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/build_issue')) return ok(ISSUE);
    return ok(path.includes('/rpc/') ? null : []);
  });
});

const order = (page: import('@playwright/test').Page) =>
  page
    .locator('.side')
    .evaluateAll((sides) =>
      sides.map((s) =>
        [...s.querySelectorAll('article.page')].map((a) =>
          Number(/^Page (\d+)/.exec(a.getAttribute('aria-label') ?? '')?.[1])
        )
      )
    );

test('the booklet imposes the pages for a two-sided A4 print', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  await page.getByRole('link', { name: 'Booklet to print' }).click();
  await expect(page).toHaveURL(/view=booklet/);
  await expect(page.getByRole('heading', { name: 'Booklet to print' })).toBeVisible();
  await expect(page.locator('.side')).toHaveCount(4);
  expect(await order(page)).toEqual([
    [8, 1],
    [2, 7],
    [6, 3],
    [4, 5]
  ]);
  await expect(page.getByText('Sheet 1, front')).toBeVisible();
  await expect(page.getByText('Sheet 2, back')).toBeVisible();
  // The imposed sheets read out of order, so they are kept from screen readers.
  await expect(page.locator('.sheets')).toHaveAttribute('inert', '');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);

  // Black and white greys the pages.
  await page.getByLabel('Black and white').check();
  const filter = await page
    .locator('.side .page')
    .first()
    .evaluate((el) => getComputedStyle(el).filter);
  expect(filter).toContain('grayscale');

  // In print, each side is one A4 landscape sheet and nothing else prints.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  // Running heads and folios print, though the site's print rules hide headers and footers.
  await expect(page.locator('.side .head').first()).toBeVisible();
  await expect(page.locator('.side .foot').first()).toBeVisible();
  const box = await page.locator('.side .halves').first().boundingBox();
  if (!box) throw new Error('no side');
  // 297 mm × 210 mm at 96 dpi.
  expect(Math.round(box.width)).toBe(1123);
  expect(Math.round(box.height)).toBe(794);
});

test('page order prints the eight pages in reading order', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02&view=booklet');
  await page.getByRole('link', { name: 'Print in page order' }).click();
  await expect(page).toHaveURL(/view=pages/);
  await expect(page.getByRole('heading', { name: 'The Build in page order' })).toBeVisible();
  await expect(page.locator('article.page')).toHaveCount(8);
  await expect(page.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the magazine' }).click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(page.getByRole('region', { name: 'The Build · for learners' })).toBeVisible();
});

test('How to print and fold is one printable sheet', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02&view=booklet');
  await page.getByRole('link', { name: 'How to print and fold' }).click();
  await expect(
    page.getByRole('heading', { name: 'How to print and fold The Build' })
  ).toBeVisible();
  await expect(page.locator('.steps li')).toHaveCount(6);
  await expect(page.getByRole('img', { name: /Folding two sheets/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print this sheet' })).toBeVisible();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);
});
