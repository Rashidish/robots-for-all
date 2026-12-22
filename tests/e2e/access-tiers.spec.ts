// Access tiers AP-a1 (docs/specs/access-and-profile.md AP-1, AP-2, AP-4): signed out, the first 5
// lessons of the Lessons list open; the 6th shows Register free to keep going and hides the lesson;
// someone registered on the phone sees it whole. The switch is off on this build, so the test sets
// the owner's preview flag of the drafts site.
import { expect, test } from './fixtures';

const lessonLinks = async (page: import('@playwright/test').Page) => {
  await page.goto('/lessons/');
  const hrefs = await page
    .locator('#for-school a[href^="/lessons/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  return [...new Set(hrefs.filter((h) => /^\/lessons\/[^/]+\/$/.test(h)))];
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-try-preview', '1'));
});

test('the 6th lesson asks to register; the first five open', async ({ page }) => {
  const lessons = await lessonLinks(page);
  expect(lessons.length).toBeGreaterThan(5);

  await page.goto(lessons[0] ?? '/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('try-gate')).toHaveCount(0);

  await page.goto(lessons[5] ?? '/');
  const gate = page.getByTestId('try-gate');
  await expect(gate.getByRole('heading', { name: 'Register free to keep going' })).toBeVisible();
  await expect(gate.getByRole('link', { name: 'Register free' })).toHaveAttribute(
    'href',
    '/account/'
  );
  await expect(gate.getByRole('link', { name: "I'm registered: sign in" })).toBeVisible();
  // The title stays; the lesson's steps are hidden.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.lesson-body')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('someone registered on the phone sees the 6th lesson whole', async ({ page }) => {
  const lessons = await lessonLinks(page);
  await page.addInitScript(() =>
    localStorage.setItem('rfa-session', JSON.stringify({ userId: 'u-test' }))
  );
  await page.goto(lessons[5] ?? '/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('try-gate')).toBeHidden();
});

test('Stay safe stays open signed out', async ({ page }) => {
  // Every Cyber topic is open, here the last one in the folder list.
  await page.goto('/cyber/one-time-codes/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('try-gate')).toHaveCount(0);
});

test('without the preview flag the switch keeps the gate off', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const lessons = await lessonLinks(page);
  await page.goto(lessons[5] ?? '/');
  await expect(page.getByTestId('try-gate')).toBeHidden();
  await expect(page.locator('.lesson-body')).toBeVisible();
  await context.close();
});
