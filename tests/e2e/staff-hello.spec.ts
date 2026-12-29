// Staff kit SK-1 (docs/specs/staff-kit.md §2): Rashid's Hello page at /rashid on a 360 px phone.
import { expect, test, waitForServiceWorker } from './fixtures';

const PAGE = '/rashid/';

test.describe('staff Hello page (SK-1)', () => {
  test('/rashid opens the page: name, role, the two buttons, Email and Website, noindex', async ({
    page
  }) => {
    // The address on the QR code, without the slash (Cloudflare Pages adds it).
    await page.goto('/rashid');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rashid Ishmail');
    await expect(page.getByText('Founder, Robots For All')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    const save = page.getByRole('link', { name: 'Save my contact' });
    await expect(save).toHaveAttribute('href', '/rashid.vcf');
    await expect(page.getByRole('link', { name: 'Open Robots For All' })).toHaveAttribute(
      'href',
      '/'
    );
    await expect(page.getByRole('link', { name: 'Email Rashid' })).toHaveAttribute(
      'href',
      'mailto:info@robotsforall.org.za'
    );
    await expect(page.getByRole('link', { name: 'Visit the website' })).toBeVisible();
    // No work phone yet: no Call tile, and never a phone number as page text.
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(/\+27|\b0\d{2} ?\d{3} ?\d{4}\b/);
    // The page fits the 360 px screen: nothing wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360
    );
  });

  test('Save my contact works at once and downloads the vCard', async ({ page }) => {
    await page.goto(PAGE);
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Save my contact' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('rashid.vcf');
    await expect(page.getByRole('status')).toHaveText('Rashid Ishmail added to your contacts');
    await expect(page.getByRole('button', { name: 'Saved to your phone' })).toBeVisible();
  });

  test('the vCard is text/vcard as an attachment, with no photo', async ({ request }) => {
    const r = await request.get('/rashid.vcf');
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toBe('text/vcard; charset=utf-8');
    expect(r.headers()['content-disposition']).toBe('attachment; filename="rashid.vcf"');
    const text = await r.text();
    expect(text).toContain('FN:Rashid Ishmail\r\n');
    expect(text).toContain('URL:https://robotsforall.org.za/rashid\r\n');
    expect(text).not.toMatch(/PHOTO|TEL/);
  });

  test('the animation plays on every visit and on refresh; tapping the logo replays it', async ({
    page
  }) => {
    await page.goto(PAGE);
    const running = () =>
      page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    expect(await running()).toBeGreaterThan(10);
    await page.reload();
    expect(await running()).toBeGreaterThan(10);
    // Let it finish, then replay from the logo.
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    await page.getByRole('button', { name: 'Replay the logo animation' }).click();
    expect(await running()).toBeGreaterThan(10);
  });

  test('reduce motion shows the finished page, with no gold line', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(PAGE);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(page.locator('.lg-hand')).toBeHidden();
    await expect(page.locator('.lg-fill')).toBeVisible();
  });

  test('lite mode (Save-Data) has no animation', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        value: { saveData: true, effectiveType: '4g' }
      });
    });
    await page.goto(PAGE);
    await expect(page.locator('html')).toHaveAttribute('data-lite', '');
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  test('counts the visit once, signed out', async ({ page }) => {
    const counts: { body: string; cookie: string | undefined; auth: string | undefined }[] = [];
    await page.route('**/db/rest/v1/rpc/count_staff_page_view', async (route) => {
      const r = route.request();
      counts.push({
        body: r.postData() ?? '',
        cookie: r.headers()['cookie'],
        auth: r.headers()['authorization']
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
    });
    await page.goto(PAGE);
    await expect.poll(() => counts.length).toBe(1);
    expect(counts[0]).toEqual({ body: '{"p_slug":"rashid"}', cookie: undefined, auth: undefined });
  });

  test('is small: everything it loads is under 60 KB', async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'networkidle' });
    // Uncompressed sizes of the page and every file it loaded (the count call aside).
    const bytes = await page.evaluate(() =>
      [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
        .filter((e) => !e.name.includes('/db/'))
        .reduce((n, e) => n + (e as PerformanceResourceTiming).decodedBodySize, 0)
    );
    expect(bytes).toBeGreaterThan(10_000);
    expect(bytes).toBeLessThan(60 * 1024);
  });

  test('works offline after one visit, with its vCard', async ({ page, context }) => {
    await page.goto(PAGE);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const c = await caches.open('rfa-pages');
          return Boolean((await c.match('/rashid/')) && (await c.match('/rashid.vcf')));
        })
      )
      .toBe(true);
    await waitForServiceWorker(page);
    await context.setOffline(true);
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rashid Ishmail');
    expect(await page.evaluate(async () => (await fetch('/rashid.vcf')).text())).toContain(
      'FN:Rashid Ishmail'
    );
  });
});
