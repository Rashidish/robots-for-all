import { expect, test } from './fixtures';

// The Junior tab (junior-tab JT-1, JT-4) on a 360 px phone: picture tiles that speak their name
// on the first tap and open on the second. (The landing page, LP-a, links Junior through What we
// offer rather than a home tile.)
test('the Junior tab shows its picture tiles', async ({ page }) => {
  await page.goto('/junior/');
  const tiles = page.locator('a[data-tile]');
  // Seven with the AI Lab on: Teach the computer is Junior AI (ai-lab AI-23).
  await expect(tiles).toHaveCount(7);
  await expect(tiles).toHaveText([
    'Code',
    'Stories',
    'Build',
    'Parts',
    'Stay safe',
    'My badges',
    'Teach the computer'
  ]);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});

test('a tile speaks first, then opens on the second tap', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    const synth = window.speechSynthesis;
    synth.speak = (u: SpeechSynthesisUtterance) => {
      said.push(u.text);
      u.onend?.(new Event('end') as SpeechSynthesisEvent);
    };
  });
  await page.goto('/junior/');
  const build = page.getByTestId('junior-tile-build');
  await build.click();
  await expect(page).toHaveURL(/\/junior\/$/);
  await expect(build).toHaveClass(/armed/);
  // The screen's prompt on arrival (JT-5), then the tile's name.
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
    'Tap a picture to hear it. Tap it again to go.',
    'Build'
  ]);
  await build.click();
  await expect(page).toHaveURL(/\/junior\/build\/$/);
  await expect(page.getByTestId('junior-build').getByRole('link')).not.toHaveCount(0);
  await page.getByTestId('junior-home').click();
  await expect(page).toHaveURL(/\/junior\/$/);
});

test('the keyboard opens a tile at once', async ({ page }) => {
  await page.goto('/junior/');
  await page.getByTestId('junior-tile-safe').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/junior\/safe\/$/);
  await expect(page.getByText('picture story comes here soon')).toBeVisible();
});

test('the picture blocks, stories and part cards live under /junior/ and lead back home (JT-a2)', async ({
  page
}) => {
  for (const [tile, url] of [
    ['code', /\/junior\/code\/$/],
    ['stories', /\/junior\/stories\/$/],
    ['parts', /\/junior\/parts\/$/]
  ] as const) {
    await page.goto('/junior/');
    await page.getByTestId(`junior-tile-${tile}`).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(url);
    await page.getByTestId('junior-home').click();
    await expect(page).toHaveURL(/\/junior\/$/);
  }
});

const stubSpeech = () => {
  const said: string[] = [];
  (window as unknown as { said: string[] }).said = said;
  window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
    said.push(u.text);
    u.onend?.(new Event('end') as SpeechSynthesisEvent);
  };
};
const said = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { said: string[] }).said);

test('Bona is on every Junior screen, a picture without words (JT-9, JT-d)', async ({ page }) => {
  for (const path of ['/junior/parts/', '/junior/code/', '/junior/stories/']) {
    await page.goto(path);
    const bona = page.getByTestId('junior-bona');
    await expect(bona).toBeVisible();
    await expect(bona.locator('svg')).toHaveCount(1);
    await expect(bona).toHaveText('');
  }
});

test('Bona stops talking when the words end (JT-d)', async ({ page }) => {
  await page.addInitScript(stubSpeech);
  await page.goto('/junior/parts/');
  await expect.poll(() => said(page)).toHaveLength(1);
  await expect(page.getByTestId('junior-bona')).not.toHaveClass(/speaking/);
});

test('a Junior screen speaks its prompt, says it again, and has only the Home way out (JT-5, JT-6)', async ({
  page
}) => {
  await page.addInitScript(stubSpeech);
  await page.goto('/junior/parts/');
  await expect.poll(() => said(page)).toEqual(['Tap a card to hear a robot part.']);
  await page.getByTestId('junior-say-again').click();
  await expect
    .poll(() => said(page))
    .toEqual(['Tap a card to hear a robot part.', 'Tap a card to hear a robot part.']);
  // No site header, bottom menu, footer or back links to leave by.
  await expect(page.locator('nav.bottom')).toHaveCount(0);
  await expect(page.locator('footer')).toHaveCount(0);
  await expect(page.locator('.back')).toHaveCount(0);
  await expect(page.getByTestId('junior-home')).toHaveAttribute('href', '/junior/');
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});

test('For grown-ups opens only when held; a quick tap asks for a grown-up (JT-6)', async ({
  page
}) => {
  await page.addInitScript(stubSpeech);
  await page.goto('/junior/build/');
  const gate = page.getByTestId('junior-gate');
  const leave = page.getByTestId('junior-leave');
  await gate.click();
  await expect(leave).toBeHidden();
  await expect.poll(() => said(page)).toContain('Ask a grown-up to help you.');
  await gate.hover();
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await expect(leave).toBeVisible();
  await expect(gate).toHaveAttribute('aria-expanded', 'true');
  await leave.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('nav.bottom')).toHaveCount(1);
});

test('the keyboard holds the grown-up gate too, and Escape closes it', async ({ page }) => {
  await page.goto('/junior/');
  const gate = page.getByTestId('junior-gate');
  await gate.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(2300);
  await page.keyboard.up('Enter');
  await expect(page.getByTestId('junior-leave')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('junior-leave')).toBeHidden();
});

test("the grown-ups' corner: lessons by grade, sheets, codes; Junior lessons in the frame (JT-8)", async ({
  page
}) => {
  await page.goto('/junior/code/');
  // The editor's grown-ups' links are behind the gate, not on the child's screen.
  await expect(page.getByRole('link', { name: 'Arrow cards' })).toBeHidden();
  const gate = page.getByTestId('junior-gate');
  await gate.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(2300);
  await page.keyboard.up('Enter');
  const grown = page.locator('#junior-grown');
  await expect(grown.getByRole('link', { name: 'Arrow cards' })).toBeVisible();
  await grown.getByTestId('junior-corner').click();
  await expect(page).toHaveURL(/\/junior\/teacher\/$/);
  await expect(
    page.getByRole('heading', { name: 'Junior lessons by grade', level: 2 })
  ).toBeVisible();
  const gradeR = page.getByTestId('junior-lessons-0');
  await expect(gradeR.getByRole('link', { name: 'What is a robot?' })).toHaveAttribute(
    'href',
    '/lessons/j-robot-01/'
  );
  await gradeR.getByRole('link', { name: 'What is a robot?' }).click();
  await expect(page.getByTestId('junior-home')).toBeVisible();
  await expect(page.locator('nav.bottom')).toHaveCount(0);
  await expect(page.locator('p.back')).toHaveCount(0);
  await expect(page.locator('#junior-grown a[href="/junior/teacher/#lessons"]')).toHaveCount(1);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});

test('Junior lessons have no AI helper (JT-10)', async ({ page }) => {
  await page.goto('/lessons/j-robot-01/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What is a robot?');
  await expect(page.locator('[data-helper]')).toHaveCount(0);
  // A phone that opened Junior stays in it (JT-15): a grown-up's phone for the next lesson.
  await page.evaluate(() => localStorage.removeItem('rfa-junior-stay'));
  await page.goto('/lessons/p1-crank-01/');
  await expect(page.locator('[data-helper]')).toHaveCount(1);
});
