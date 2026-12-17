import { expect, test } from './fixtures';

// The Junior tab (junior-tab JT-1, JT-4) on a 360 px phone: a Junior tile on the home page, six
// picture tiles that speak their name on the first tap and open on the second.
test('the home page opens the Junior tab with six picture tiles', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Junior', exact: true }).click();
  await expect(page).toHaveURL(/\/junior\/$/);
  const tiles = page.locator('a[data-tile]');
  await expect(tiles).toHaveCount(6);
  await expect(tiles).toHaveText(['Code', 'Stories', 'Build', 'Parts', 'Stay safe', 'My badges']);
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
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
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
