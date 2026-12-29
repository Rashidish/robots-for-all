// Access tiers AP-a1 to AP-a2b3 (docs/specs/access-and-profile.md AP-1, AP-2, AP-4): signed out, the first 5
// lessons of the Lessons list open; the 6th shows Register free to keep going and hides the lesson;
// someone registered on the phone sees it whole. The switch is off on this build, so the test sets
// the owner's preview flag of the drafts site.
import { expect, test, sim } from './fixtures';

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

test("a lesson's printable sheets follow its tries; a registered adult prints them (AP-b5a)", async ({
  page
}) => {
  const lessons = await lessonLinks(page);
  const sheetOf = async (lesson: string) => {
    await page.goto(lesson);
    const hrefs = await page
      .locator('a[href^="/templates/"]')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    return hrefs.find((h) => /^\/templates\/[^/]+\/[^/]+\/$/.test(h));
  };
  let first: string | undefined;
  for (const l of lessons.slice(0, 5)) if (!first) first = await sheetOf(l);
  let past: string | undefined;
  for (const l of lessons.slice(5)) if (!past) past = await sheetOf(l);
  expect(first).toBeTruthy();
  expect(past).toBeTruthy();

  await page.goto(first ?? '/');
  await expect(page.locator('img.sheet')).toBeVisible();
  await expect(page.getByTestId('try-gate')).toHaveCount(0);

  await page.goto(past ?? '/');
  await expect(page.getByTestId('try-gate')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('img.sheet')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print template' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  await page.evaluate(() =>
    localStorage.setItem('rfa-session', JSON.stringify({ userId: 'u-adult' }))
  );
  await page.goto(past ?? '/');
  await expect(page.locator('img.sheet')).toBeVisible();
  await expect(page.getByTestId('try-gate')).toBeHidden();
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

test('the 6th Junior mission shows the picture gate; the first five open (AP-a2b2)', async ({
  page
}) => {
  await page.goto('/junior/code/');
  const missions = page.locator('nav.missions button');
  await expect(missions.nth(5)).toBeVisible();
  await missions.nth(4).click();
  await expect(page.getByTestId('junior-try-panel')).toHaveCount(0);
  await missions.nth(5).click();
  const panel = page.getByTestId('junior-try-panel');
  await expect(panel.getByRole('heading', { name: 'Ask a grown-up' })).toBeVisible();
  await expect(page.locator('p.task')).toHaveCount(0);
  await expect(page.getByTestId('junior-try-register')).toHaveAttribute('href', '/account/');
  await missions.nth(0).click();
  await expect(page.getByTestId('junior-try-panel')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('Junior stories: Say no stays open, the 7th asks for a grown-up (AP-a2b2)', async ({
  page
}) => {
  await page.goto('/junior/stories/');
  const picker = page.locator('.picker button');
  await expect(picker.nth(6)).toBeVisible();
  await picker.nth(5).click();
  await expect(page.getByTestId('junior-try-panel')).toHaveCount(0);
  await picker.nth(6).click();
  await expect(page.getByTestId('junior-try-panel')).toBeVisible();
  await expect(page.locator('svg.stage')).toHaveCount(0);
});

test('someone registered on the phone has every mission (AP-a2b2)', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('rfa-session', JSON.stringify({ userId: 'u-test' }))
  );
  await page.goto('/junior/code/');
  await page.locator('nav.missions button').nth(5).click();
  await expect(page.locator('p.task')).toBeVisible();
  await expect(page.getByTestId('junior-try-panel')).toHaveCount(0);
});

test('a learner signed in on the phone has every mission (AP-a2b2)', async ({ page }) => {
  await page.goto('/junior/code/');
  // A learner's session as sign-in keeps it (ADR-0013: IndexedDB rfa-learners).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: 'l-test',
            nickname: 'Test',
            avatar: 'sun',
            token: 't',
            expiresAt: Date.now() / 1000 + 86400
          });
          tx.oncomplete = () => resolve();
        };
      })
  );
  await page.reload();
  await page.locator('nav.missions button').nth(5).click();
  await expect(page.locator('p.task')).toBeVisible();
  await expect(page.getByTestId('junior-try-panel')).toHaveCount(0);
});

test('the World list: the first five worlds open, the 6th asks to register (AP-a2b3)', async ({
  page
}) => {
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await (await sim(page)).getByRole('button', { name: 'Robot', exact: true }).click();
  const pick = (await sim(page)).getByLabel('World', { exact: true });
  const worlds = await pick
    .locator('option')
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(worlds.length).toBeGreaterThan(5);
  await pick.selectOption(worlds[4] ?? '');
  await expect(page.getByTestId('world-try-gate')).toHaveCount(0);
  await expect((await sim(page)).locator('.robot-world canvas')).toBeVisible();
  await pick.selectOption(worlds[5] ?? '');
  const gate = page.getByTestId('world-try-gate');
  await expect(gate.getByRole('heading', { name: 'Register free to keep going' })).toBeVisible();
  await expect(gate.getByRole('link', { name: 'Register free' })).toHaveAttribute(
    'href',
    '/account/'
  );
  await expect((await sim(page)).locator('.robot-world canvas')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('someone registered on the phone has every world (AP-a2b3)', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('rfa-session', JSON.stringify({ userId: 'u-test' }))
  );
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await (await sim(page)).getByRole('button', { name: 'Robot', exact: true }).click();
  const pick = (await sim(page)).getByLabel('World', { exact: true });
  const last = await pick.locator('option').last().getAttribute('value');
  await pick.selectOption(last ?? '');
  await expect((await sim(page)).locator('.robot-world canvas')).toBeVisible();
  await expect(page.getByTestId('world-try-gate')).toHaveCount(0);
});
