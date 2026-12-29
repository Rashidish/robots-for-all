import { expect, test } from './fixtures';

// The shared frame (all pages revamp APR-1 to APR-4) on a 360 px phone: the floating glass header
// that shrinks after 48 px of scroll, the glass bottom menu, lite mode and no angled edges.

test('the header floats with the label and the page title, then shrinks to 56 px (APR-1)', async ({
  page
}) => {
  await page.goto('/machines/');
  const header = page.getByTestId('site-header');
  await expect(header).toHaveCSS('position', 'fixed');
  await expect(page.getByTestId('header-title')).toHaveText(
    (await page.locator('main h1').first().textContent())?.trim() ?? ''
  );
  // The page's own title stays for screen readers; the header's copy is hidden from them.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(header.locator('.head-titles')).toHaveAttribute('aria-hidden', 'true');
  expect((await header.boundingBox())?.height).toBe(112);
  // Content starts below the full header, not under it.
  const firstText = await page.locator('main p').first().boundingBox();
  expect(firstText?.y ?? 0).toBeGreaterThanOrEqual(112);

  await page.mouse.wheel(0, 400);
  await expect(header).toHaveAttribute('data-scrolled', '');
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(56);
  await expect(header.locator('.brand')).toBeHidden();
  await expect(page.getByTestId('header-title')).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(header).not.toHaveAttribute('data-scrolled', '');
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(112);
});

test('reduce motion: the header changes size without animating (APR-1)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/lessons/');
  const duration = await page
    .getByTestId('site-header')
    .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  expect(duration).toBeLessThan(0.01);
});

test('the bottom menu is glass, the current item petrol with a gold bar (APR-2)', async ({
  page
}) => {
  await page.goto('/lessons/');
  const menu = page.locator('nav.bottom');
  expect(await menu.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur');
  const current = menu.locator('a[aria-current="page"]');
  await expect(current).toHaveText(/Lessons/);
  await expect(current).toHaveCSS('color', 'rgb(8, 126, 139)');
  const bar = await current.evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
  expect(bar).toBe('rgb(247, 193, 26)');
});

test('lite mode (Save-Data) drops every blur (APR-3)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true, effectiveType: '4g' },
      configurable: true
    });
  });
  await page.goto('/lessons/');
  await expect(page.locator('html')).toHaveAttribute('data-lite', '');
  for (const sel of ['[data-testid="site-header"]', 'nav.bottom']) {
    expect(await page.locator(sel).evaluate((el) => getComputedStyle(el).backdropFilter)).toBe(
      'none'
    );
  }
});

for (const path of ['/', '/lessons/', '/lessons/p1-crank-01/', '/machines/', '/about/']) {
  test(`no angled edges on ${path} (APR-4)`, async ({ page }) => {
    await page.goto(path);
    const angled = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => {
          const s = getComputedStyle(el);
          return /polygon/.test(s.clipPath) || /skew/.test(s.transform + s.rotate);
        })
        .map((el) => el.className.toString())
    );
    expect(angled).toEqual([]);
  });
}

test('the code editor keeps its tool frame: no shared header or bottom menu', async ({ page }) => {
  await page.goto('/code/');
  await expect(page.getByTestId('site-header')).toHaveCount(0);
  await expect(page.locator('nav.bottom')).toHaveCount(0);
});
