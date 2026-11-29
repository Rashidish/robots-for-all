import { expect, test } from './fixtures';

test.describe('Electronics on a 360 px phone (electronics spec E-2)', () => {
  test('the Electronics tab lists topics by body family', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Electronics' })
      .click();
    await expect(page).toHaveURL(/\/electronics\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Electronics library');
    const families = page.getByRole('heading', { level: 2 });
    await expect(families).toContainText(['Brain', 'Senses', 'Muscles', 'Power']);
    await page.getByRole('link', { name: 'Microcontroller' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Microcontroller');
    // The board comparison (EL-8), with rough prices.
    const boards = page.getByRole('table');
    await expect(boards.getByRole('rowheader', { name: 'BBC micro:bit' })).toBeVisible();
    await expect(boards.getByRole('rowheader', { name: 'ESP32' })).toBeVisible();
    await expect(page.getByText('Prices are rough (2026)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Computer or microcontroller?' })).toBeVisible();
    // "Used in" is worked out from the lessons' electronics lists.
    await expect(
      page.getByRole('region', { name: 'Used in' }).getByRole('link', { name: 'Blink a heart' })
    ).toBeVisible();
  });

  test('a Power topic puts its safety box, with the voltage, first (EL-2)', async ({ page }) => {
    await page.goto('/electronics/battery-pack/');
    const safety = page.getByRole('region', { name: /Safety/ });
    await expect(safety).toContainText('Voltage: 3 V (2 × AA)');
    await expect(safety).toContainText('Never coin or button cells');
    // The box comes before the picture and the card.
    const order = await page.evaluate(() => {
      const box = document.querySelector('.safety');
      const pic = document.querySelector('figure.picture');
      return box && pic ? box.compareDocumentPosition(pic) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    });
    expect(order).toBeTruthy();
  });

  test('a lesson strip shows mechanical parts, then electronic ones, and opens their cards (EL-5)', async ({
    page
  }) => {
    await page.goto('/lessons/p2-robot-01/');
    const strip = page.getByRole('region', { name: 'Parts in this robot' });
    await expect(strip.getByRole('link')).toHaveText([
      /Wheel and axle/,
      /Microcontroller/,
      /Battery pack/
    ]);
    await strip.getByRole('link', { name: /Battery pack/ }).click();
    const card = page.getByRole('dialog', { name: 'Battery pack' });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: 'More about Battery pack' }).click();
    await expect(page).toHaveURL(/\/electronics\/battery-pack\/$/);
  });
});
