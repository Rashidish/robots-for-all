// Class kit (robot-parts-next spec §2.3) on a 360 px phone: one lesson or several, counted by how
// each part is shared, one shopping list.
import { expect, test } from './fixtures';

test.describe('Class kit', () => {
  test('a lesson links to its class kit, counted for 30 learners in groups of 4', async ({
    page
  }) => {
    await page.goto('/lessons/p1-crank-01/');
    await page.getByRole('link', { name: 'Make a class kit' }).click();
    await expect(page).toHaveURL(/\/kit\/\?lessons=p1-crank-01$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Class kit');
    const list = page.getByRole('region', { name: 'Shopping list' });
    await expect(list).toContainText('30 learners · 8 groups');
    await expect(list).toContainText('60 × Thin cardboard');
    await expect(list).toContainText('8 × Glue stick (one per group)');
    await expect(list).toContainText('An adult must handle: Wooden skewer.');
    await expect(list).toContainText('with stand-ins');

    await page.getByLabel('Learners', { exact: true }).fill('12');
    await expect(list).toContainText('12 learners · 3 groups');
    await expect(list).toContainText('3 × Glue stick');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('Board care lists the board protection: bags, cases, battery holders, one box', async ({
    page
  }) => {
    await page.goto('/kit/?lessons=p2-care-01');
    const list = page.getByRole('region', { name: 'Shopping list' });
    await expect(list).toContainText('30 learners · 8 groups');
    await expect(list).toContainText('8 × Anti-static bag, one per board');
    await expect(list).toContainText('8 × Clear case for the micro:bit and motor board');
    await expect(list).toContainText('8 × Insulated battery holder for 2 AA batteries');
    await expect(list).toContainText('1 × Storage box with a slot for each board');
  });

  test('a set of lessons makes one list and stays in the address', async ({ page }) => {
    await page.goto('/lessons/');
    await page.getByRole('link', { name: 'Make a class kit for several lessons' }).click();
    const list = page.getByRole('region', { name: 'Shopping list' });
    await expect(list).toContainText('Choose at least one lesson');
    await page.getByText('Phase 1', { exact: false }).first().click();
    const boxes = page.getByRole('checkbox');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await expect(page.getByText('2 lessons chosen')).toBeVisible();
    await expect(page).toHaveURL(/lessons=[a-z0-9-]+,[a-z0-9-]+/);
    await expect(page.getByRole('button', { name: 'Print the shopping list' })).toBeVisible();
  });
});
