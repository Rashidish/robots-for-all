import { expect, test } from './fixtures';

// The way into Junior without reading (junior-tab JT-13 to JT-15) on a 360 px phone: the picture
// door on Home and Lessons, Junior and Nuggets in the menu, and the child kept in Junior.
const stubSpeech = () => {
  const said: string[] = [];
  (window as unknown as { said: string[] }).said = said;
  window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
    said.push(u.text);
    u.onend?.(new Event('end') as SpeechSynthesisEvent);
  };
};

for (const path of ['/', '/lessons/']) {
  test(`the picture door on ${path} speaks first, then opens Junior (JT-13)`, async ({ page }) => {
    await page.addInitScript(stubSpeech);
    await page.goto(path);
    const door = page.getByTestId('junior-door');
    await expect(door).toBeVisible();
    // No words on the tile; screen readers hear its name.
    await expect(door).toHaveText('');
    await expect(door).toHaveAccessibleName('Junior, for Grades R to 2');
    await door.click();
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(page).toHaveURL(new RegExp(`${escaped}$`));
    await expect(door).toHaveClass(/armed/);
    expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
      'Junior'
    ]);
    await door.click();
    await expect(page).toHaveURL(/\/junior\/$/);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });
}

// JR-ART: the whole Mpho with Bona, and the line-art entrance once per session when in view.
const runningAnimations = (page: import('@playwright/test').Page) =>
  page
    .getByTestId('junior-door')
    .evaluate(
      (door) =>
        door.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length
    );

for (const path of ['/', '/lessons/']) {
  test(`the door on ${path} shows Mpho and plays his entrance once a session (JR-ART)`, async ({
    page
  }) => {
    await page.goto(path);
    const door = page.getByTestId('junior-door');
    await door.scrollIntoViewIfNeeded();
    await expect(door.locator('svg .bona')).toHaveCount(1);
    await expect(door.locator('img')).toHaveCount(0);
    await expect(door).toHaveClass(/\bplay\b/);
    await expect(door).not.toHaveClass(/\bseen\b/);
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('rfa-jdoor-seen')), { timeout: 6000 })
      .toBe('1');
    // A second load in the same session: the finished picture, no replay.
    await page.reload();
    await door.scrollIntoViewIfNeeded();
    await expect(door).toHaveClass(/\bseen\b/);
    await expect(door).not.toHaveClass(/\bplay\b/);
    expect(await runningAnimations(page)).toBe(0);
    const shot = await door.boundingBox();
    expect(shot?.width ?? 0).toBeLessThanOrEqual(360);
  });
}

test('with reduce motion the door shows the finished Mpho (JR-ART)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const door = page.getByTestId('junior-door');
  await door.scrollIntoViewIfNeeded();
  await expect(door).toHaveClass(/\bplay\b/);
  expect(await runningAnimations(page)).toBe(0);
  const looks = await door
    .locator('svg .bona-eye circle')
    .first()
    .evaluate((c) => {
      const s = getComputedStyle(c);
      return [s.opacity, s.strokeDashoffset, s.fillOpacity];
    });
  expect(looks).toEqual(['1', '0px', '1']);
});

test('the door shows the finished Mpho without JavaScript (JR-ART)', async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL: test.info().project.use.baseURL
  });
  const page = await context.newPage();
  await page.goto('/lessons/');
  await expect(page.getByTestId('junior-door')).toHaveClass(/\bseen\b/);
  await context.close();
});

// CHAR-ENT: the same entrance for Mpho and Bona on the Junior home and a Nugget chapter map, each
// place remembered on its own, so the door having played leaves them to play.
for (const [path, place] of [
  ['/junior/', 'junior-home'],
  ['/nuggets/adventure/dawn-to-dusk/', 'chapter']
] as const) {
  test(`Mpho and Bona make their entrance on ${path} (CHAR-ENT)`, async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => sessionStorage.setItem('rfa-jdoor-seen', '1'));
    await page.goto(path);
    const pic = page.locator(`[data-char-ent="${place}"]`);
    await expect(pic).toHaveAttribute('aria-hidden', 'true');
    await expect(pic.locator('svg .bona')).toHaveCount(1);
    await expect(pic).toHaveClass(/\bplay\b/);
    await expect
      .poll(() => page.evaluate((k) => sessionStorage.getItem(k), `rfa-${place}-seen`), {
        timeout: 6000
      })
      .toBe('1');
    await page.reload();
    await expect(pic).toHaveClass(/\bseen\b/);
    await expect(pic).not.toHaveClass(/\bplay\b/);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });
}

test('Enter opens the picture door at once (JT-13)', async ({ page }) => {
  await page.goto('/lessons/');
  await page.getByTestId('junior-door').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/junior\/$/);
});

test('the menu lists Junior first as a gold chip, and Nuggets (JT-14)', async ({ page }) => {
  await page.goto('/lessons/');
  await page.locator('.bottom summary').click();
  const links = page.locator('.bottom .sheet a');
  await expect(links.first()).toHaveText('Junior (Grades R–2)');
  await expect(links.first()).toHaveAttribute('href', /\/junior\/$/);
  await expect(
    page.locator('.bottom .sheet').getByRole('link', { name: 'Nuggets' })
  ).toHaveAttribute('href', /\/nuggets\/$/);
  const colours = await page
    .getByTestId('menu-junior')
    .evaluate((a) => [getComputedStyle(a).backgroundColor, getComputedStyle(a).color]);
  expect(colours).toEqual(['rgb(247, 193, 26)', 'rgb(59, 46, 5)']);
  // The chip shows the new Mpho (JR-ART), still, from public/junior/mpho.svg.
  const img = page.getByTestId('menu-junior').locator('img');
  await expect(img).toHaveAttribute('src', '/junior/mpho.svg');
  expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  const svg = await (await page.request.get('/junior/mpho.svg')).text();
  expect(svg).toContain('Bona');
  expect(svg).not.toMatch(/animation|<animate/);
});

test('a phone that opened Junior stays there until a grown-up leaves it (JT-15)', async ({
  page
}) => {
  await page.goto('/junior/');
  // Home, Lessons or the browser's back button: back to the Junior home.
  await page.goto('/');
  await expect(page).toHaveURL(/\/junior\/$/);
  await page.goto('/lessons/');
  await expect(page).toHaveURL(/\/junior\/$/);
  // The grown-ups' corner is still open, and its Leave Junior turns it off for this phone.
  await page.goto('/junior/teacher/');
  await expect(page).toHaveURL(/\/junior\/teacher\/$/);
  await page.getByTestId('junior-leave-phone').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).not.toHaveURL(/\/junior\//);
  await page.goto('/lessons/');
  await expect(page).toHaveURL(/\/lessons\/$/);
});

test("the frame's Leave the Junior tab, behind the gate, also turns it off (JT-15)", async ({
  page
}) => {
  await page.goto('/junior/');
  const gate = page.getByTestId('junior-gate');
  const box = await gate.boundingBox();
  if (!box) throw new Error('no gate');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await page.getByTestId('junior-leave').click();
  await expect(page).not.toHaveURL(/\/junior\//);
  await page.goto('/code/');
  await expect(page).toHaveURL(/\/code\/$/);
});
