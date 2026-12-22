// Access tiers AP-a1 and AP-a2a (docs/specs/access-and-profile.md AP-1, AP-2, AP-4): signed out, the first 5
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

test("the 6th lesson's slides, answer sheet and Try at home ask too (AP-a2a)", async ({ page }) => {
  const lessons = await lessonLinks(page);
  const sixth = lessons[5] ?? '/';
  const first = lessons[0] ?? '/';

  await page.goto(`${first}slides/`);
  await expect(page.locator('[data-deck]')).toBeVisible();
  await expect(page.getByTestId('try-gate')).toHaveCount(0);

  await page.goto(`${sixth}slides/`);
  await expect(page.getByTestId('try-gate')).toBeVisible();
  await expect(page.locator('[data-deck]')).toBeHidden();

  await page.goto(`${sixth}answer-sheet/`);
  await expect(page.getByTestId('try-gate')).toBeVisible();
  await expect(page.locator('.answer-sheet')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test("a course's 6th module asks; its first five open (AP-a2a)", async ({ page }) => {
  await page.goto('/courses/crr-foundation/');
  const hrefs = await page
    .locator('a[href^="/courses/crr-foundation/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const modules = [
    ...new Set(
      hrefs.filter((h) => /^\/courses\/crr-foundation\/[^/]+\/$/.test(h) && !h.endsWith('/final/'))
    )
  ];
  expect(modules.length).toBeGreaterThan(5);
  await page.goto(modules[0] ?? '/');
  await expect(page.getByTestId('try-gate')).toHaveCount(0);
  await page.goto(modules[5] ?? '/');
  await expect(page.getByTestId('try-gate')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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

test('the 6th Junior lesson shows the Junior picture gate (AP-a2b1)', async ({ page }) => {
  await page.goto('/junior/build/');
  const hrefs = await page
    .locator('#junior-grades a[href^="/lessons/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const junior = [...new Set(hrefs)];
  expect(junior.length).toBeGreaterThan(5);

  await page.goto(junior[0] ?? '/');
  await expect(page.getByTestId('junior-try-gate')).toHaveCount(0);

  await page.goto(junior[5] ?? '/');
  const gate = page.getByTestId('junior-try-gate');
  await expect(gate.getByRole('heading', { name: 'Ask a grown-up' })).toBeVisible();
  await expect(gate.getByTestId('junior-try-say')).toBeVisible();
  // No grown-ups' gate here, and the lesson's steps are hidden; the title stays.
  await expect(page.getByTestId('try-gate')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.lesson-body')).toBeHidden();
  // The grown-up's ways in sit in the held corner, not on the screen.
  await expect(page.getByTestId('junior-try-register')).toHaveAttribute('href', '/account/');
  await expect(page.getByTestId('junior-try-register')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('someone registered on the phone sees the 6th Junior lesson whole (AP-a2b1)', async ({
  page
}) => {
  await page.goto('/junior/build/');
  const hrefs = await page
    .locator('#junior-grades a[href^="/lessons/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const junior = [...new Set(hrefs)];
  await page.addInitScript(() =>
    localStorage.setItem('rfa-session', JSON.stringify({ userId: 'u-test' }))
  );
  await page.goto(junior[5] ?? '/');
  await expect(page.locator('.lesson-body')).toBeVisible();
  await expect(page.getByTestId('junior-try-gate')).toBeHidden();
});
