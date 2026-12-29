// Robot recipes (robot-parts-next spec §4) on a 360 px phone.
import { expect, test } from './fixtures';

test.describe('Robot recipes', () => {
  test('the libraries list the recipes; a recipe shows its parts, lessons and kit (§4.2)', async ({
    page
  }) => {
    await page.goto('/machines/');
    const recipes = page.getByRole('region', { name: "Robots and how they're made" });
    await expect(recipes.getByRole('link')).toHaveCount(5);
    await page.goto('/electronics/');
    await recipes.getByRole('link', { name: 'Two-wheel car' }).click();
    await expect(page).toHaveURL(/\/recipes\/two-wheel-car\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two-wheel car');
    await expect(page.getByRole('img', { name: /robot car seen from above/ })).toBeVisible();
    await expect(
      page.getByText('One for each wheel: turning one faster steers the car')
    ).toBeVisible();

    // Each part opens its topic card, the same card lessons use.
    const part = page.getByRole('link', { name: 'Motor driver' });
    await part.click();
    const card = page.getByRole('dialog', { name: 'Motor driver' });
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(part).toBeFocused();

    await expect(
      page.getByRole('heading', { level: 2, name: 'Lessons that build it' })
    ).toBeVisible();
    const kit = page.getByRole('region', { name: 'What you need for the whole robot' });
    await expect(kit.getByText(/2 × Small 3 V DC hobby motor/)).toBeVisible();
    await expect(kit.getByText(/Total with real parts: R\d+–R\d+/)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Change one part' })).toBeVisible();
    await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 360);
  });

  test('a topic page lists the robots it is used in; a map links to its recipes', async ({
    page
  }) => {
    await page.goto('/machines/crank/');
    const robots = page.getByRole('region', { name: 'Used in these robots' });
    await expect(robots.getByRole('link', { name: 'Waving rhino' })).toBeVisible();
    await robots.getByRole('link', { name: 'Gear-train crane' }).click();
    await expect(page).toHaveURL(/\/recipes\/gear-crane\/$/);

    await page.goto('/electronics/');
    await page.locator('details[data-map="two-wheel-car"] > summary').click();
    await page.getByRole('link', { name: "How it's made: Two-wheel car" }).click();
    await expect(page).toHaveURL(/\/recipes\/two-wheel-car\/$/);
  });

  test('a recipe reads in isiZulu', async ({ page }) => {
    await page.goto('/zu/recipes/rhino-collar/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Ikhola yokulandelela ubhejane'
    );
    await expect(
      page.getByRole('heading', { level: 2, name: 'Shintsha ingxenye eyodwa' })
    ).toBeVisible();
  });
  test('the grades filter sits above the topic tiles and filters recipes and topics (RP-6, APR-15)', async ({
    page
  }) => {
    for (const path of ['/machines/', '/electronics/']) {
      await page.goto(path);
      const recipes = page.getByRole('region', { name: "Robots and how they're made" });
      const grade = page.getByLabel('Grade');
      await expect(grade).toBeVisible();
      // The revamp (APR-15) puts the tiles first: the filter is above the first tile, and the
      // recipes come after the tiles.
      const filter = await grade.boundingBox();
      const tile = await page.locator('[data-machine]').first().boundingBox();
      const first = await recipes.getByRole('listitem').first().boundingBox();
      expect((filter?.y ?? 0) < (tile?.y ?? 0) && (tile?.y ?? 0) < (first?.y ?? 0)).toBe(true);
      // A grade the page offers: recipes (and topics) for other grades hide.
      const value = await grade.locator('option').nth(1).getAttribute('value');
      await grade.selectOption(value ?? '');
      const expected = await recipes
        .getByRole('listitem')
        .evaluateAll(
          (items, g) =>
            items.filter((li) => (li.getAttribute('data-grades') ?? '').split(' ').includes(g))
              .length,
          value ?? ''
        );
      expect(expected).toBeLessThan(5);
      await expect(recipes.getByRole('link')).toHaveCount(expected);
      await grade.selectOption('');
      await expect(recipes.getByRole('link')).toHaveCount(5);
      await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 360);
    }
  });
});
