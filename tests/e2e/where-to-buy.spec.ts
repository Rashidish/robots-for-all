// Where to buy (robot-parts-next spec §2.6) on a 360 px phone: plain links to shops for adults,
// each marked as leaving the site; hidden while a child is using the phone.
import { expect, test } from './fixtures';

test.describe('Where to buy', () => {
  test('a lesson lists shops for a part and for the whole list', async ({ page }) => {
    await page.goto('/lessons/p1-crank-01/');
    const parts = page.locator('section.parts');
    const glue = parts.locator('li', { hasText: 'glue stick' }).first();
    await glue.getByText('Where to buy').click();
    const pna = glue.getByRole('link', { name: 'PNA' });
    await expect(pna).toBeVisible();
    await expect(pna).toHaveAttribute('href', /^https:\/\/www\.pna\.co\.za\//);
    await expect(pna).toHaveAttribute('rel', 'external noopener');
    await expect(glue).toContainText('Leaves Robots For All · uses data · prices may differ');
    // The drafts preview shows AI-drafted shops, marked; the live site waits for a person's check.
    await expect(glue).toContainText('shop not yet checked');
    // A part with a stand-in names the free stand-in first.
    const prestik = parts.locator('li', { hasText: 'Prestik' }).first();
    await prestik.getByText('Where to buy').click();
    await expect(prestik).toContainText('A free stand-in works: small ball of clay');
    await parts.getByText('Where to buy everything on this list').click();
    await expect(parts.locator('.buy-all')).toContainText('PNA');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('is hidden while a child is using the phone', async ({ page }) => {
    await page.goto('/lessons/p1-crank-01/');
    await page.evaluate(() =>
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'l1', at: Date.now() }))
    );
    await page.reload();
    await expect(page.locator('section.parts')).toContainText('glue stick');
    await expect(page.locator('[data-buy]').first()).toBeAttached();
    expect(
      await page
        .locator('[data-buy]')
        .evaluateAll((els) => els.every((e) => (e as HTMLElement).hidden))
    ).toBe(true);
    await page.goto('/kit/?lessons=p1-crank-01');
    const list = page.getByRole('region', { name: 'Shopping list' });
    await expect(list).toContainText('Glue stick');
    await expect(list.locator('details.buy')).toHaveCount(0);
  });

  test('the class kit shows shops for its parts', async ({ page }) => {
    await page.goto('/kit/?lessons=p1-crank-01');
    const list = page.getByRole('region', { name: 'Shopping list' });
    await list.getByText('Where to buy everything on this list').click();
    await expect(list).toContainText('Makro');
  });
});
