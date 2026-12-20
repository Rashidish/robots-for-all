// The Build TB-d1 (docs/specs/the-build.md TB-10, TB-11, TB-18): the flipbook on a 360 px phone
// (one page per screen, swipe and keys, focus on the new page's heading, "Page 2 of 8" said
// politely), spreads on a laptop with the Class screen button, the issue kept for no signal once
// opened, and the My magazines shelf. /db/ is faked; the cover rewrite (/build/<month>/learners/)
// is a Cloudflare rule, so the tests open /build-issue/?month=.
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
const SHELF = [
  {
    month: '2027-02',
    special: 0,
    number: 1,
    published_at: '2027-02-01T08:00:00Z',
    lang: 'en',
    cover_line: 'Robots on rhino patrol',
    cover: null,
    cover_alt: null
  }
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/build_issue')) return ok(ISSUE);
    if (path.endsWith('/rpc/build_shelf')) return ok(SHELF);
    return ok(path.includes('/rpc/') ? null : []);
  });
});

test('a phone shows one page at a time and turns by button, key and swipe', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  const book = page.getByRole('region', { name: 'The Build · for learners' });
  await expect(book.locator('.page')).toHaveCount(1);
  await expect(book.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await expect(book.getByText('Page 1 of 8', { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await book.getByRole('button', { name: 'Next page' }).click();
  await expect(book.getByRole('article', { name: /^Page 2 of 8/ })).toBeVisible();
  await expect(book.getByText('Page 2 of 8', { exact: true }).last()).toBeAttached();
  await expect(page.locator('[aria-live="polite"]')).toHaveText('Page 2 of 8');
  // Focus goes to the new page's first heading.
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused).toMatch(/^H[12]$/);

  await page.keyboard.press('End');
  await expect(book.getByRole('article', { name: /^Page 8 of 8/ })).toBeVisible();
  await expect(book.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await expect(book.getByRole('button', { name: 'Class screen' })).toBeHidden();
  await page.keyboard.press('Home');
  await expect(book.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await book.getByRole('button', { name: 'Go to page 7' }).click();
  await expect(book.getByRole('article', { name: 'Page 7 of 8: Mission board' })).toBeVisible();

  // Swipe right to left: the next page.
  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no stage');
  const y = box.y + 100;
  await stage.dispatchEvent('pointerdown', { clientX: box.x + 300, clientY: y });
  await stage.dispatchEvent('pointerup', { clientX: box.x + 80, clientY: y });
  await expect(book.getByRole('article', { name: /^Page 8 of 8/ })).toBeVisible();

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
  await page.screenshot({ path: 'test-results/build-flip-360.png' });
});

test('a laptop shows the booklet spreads and a Class screen button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/build-issue/?month=2027-02');
  const book = page.getByRole('region', { name: 'The Build · for learners' });
  await expect(book.locator('.page')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(book.locator('.page')).toHaveCount(2);
  await expect(page.locator('[aria-live="polite"]')).toHaveText('Pages 2 and 3 of 8');
  await expect(book.getByRole('button', { name: 'Class screen' })).toBeVisible();
  await expect(book.getByRole('button', { name: 'Go to page 4–5' })).toBeVisible();
  await page.screenshot({ path: 'test-results/build-flip-1280.png' });
});

test('an opened issue reads with no signal, and the shelf shows it kept', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  await expect(page.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await page.goto('/build/');
  await expect(page.getByText('1 issue collected')).toBeVisible();
  const cover = page.getByRole('link', { name: /Issue 1 · February 2027/ });
  await expect(cover).toHaveAttribute('href', '/build/2027-02/learners/');
  await expect(cover).toContainText('On this device');
  await expect(page.getByText('Coming soon').first()).toBeVisible();

  await page.unroute('**/db/**');
  await page.route('**/db/**', (route) => route.abort());
  await page.goto('/build-issue/?month=2027-02');
  await expect(page.getByText('No signal: this is the copy kept on this device.')).toBeVisible();
  await expect(page.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await page.goto('/build/');
  await expect(
    page.getByText('No signal: these are the issues kept on this device.')
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /February 2027/ })).toBeVisible();
});
