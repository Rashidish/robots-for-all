import { expect, test } from './fixtures';

test.describe('Electronics on a 360 px phone (electronics spec E-2)', () => {
  test('the Electronics tab lists topics by body family', async ({ page }) => {
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'Main' });
    await menu.getByText('Menu').click();
    await menu.getByRole('link', { name: 'Electronics', exact: true }).click();
    await expect(page).toHaveURL(/\/electronics\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Electronics library');
    const families = page.getByRole('heading', { level: 2 });
    await expect(families).toContainText(['Brain', 'Senses', 'Muscles', 'Power']);
    await page.getByRole('link', { name: 'Microcontroller', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Microcontroller');
    // The board comparison (EL-8), with rough prices.
    const boards = page.getByRole('table');
    await expect(boards.getByRole('rowheader', { name: 'BBC micro:bit' })).toBeVisible();
    await expect(boards.getByRole('rowheader', { name: 'ESP32' })).toBeVisible();
    await expect(page.getByText('Prices are rough (2026)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Computer or microcontroller?' })).toBeVisible();
    // One brief fact from history on every topic (owner, 2026-11-29).
    await expect(page.getByRole('complementary', { name: 'From history' }).first()).toContainText(
      '4004'
    );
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
      /Light sensor/,
      /DC motor/,
      /Motor driver/,
      /Battery pack/
    ]);
    await strip.getByRole('link', { name: /Battery pack/ }).click();
    const card = page.getByRole('dialog', { name: 'Battery pack' });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: 'More about Battery pack' }).click();
    await expect(page).toHaveURL(/\/electronics\/battery-pack\/$/);
  });

  test('a map: tap a part in the picture or the list to open its card (EL-6)', async ({ page }) => {
    await page.goto('/electronics/');
    await expect(page.getByRole('heading', { name: 'Explore a robot' })).toBeVisible();
    const car = page.locator('[data-map="two-wheel-car"]');
    await car.locator('summary').click();
    // Tapping the numbered part in the picture opens the card.
    await car.locator('.spots a[data-machine-card="electronics-microcontroller"]').click();
    const card = page.getByRole('dialog', { name: 'Microcontroller' });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Close' }).click();
    await expect(card).toBeHidden();
    // The numbered list works with the keyboard.
    const list = car.getByRole('list');
    await list.getByRole('link', { name: 'The battery pack at the back' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Battery pack' })).toBeVisible();
    await page.keyboard.press('Escape');
    // Every part now has its topic (E-5): the motors open the DC motor card.
    await list.getByRole('link', { name: 'The motors that turn the wheels' }).click();
    await expect(page.getByRole('dialog', { name: 'DC motor' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).not.toContainText('card coming soon');
    // A map closes again from the button at its bottom (owner, 2026-11-29).
    await car.getByRole('button', { name: /Close this map/ }).click();
    await expect(car).not.toHaveAttribute('open');
    await expect(car.locator('summary')).toBeFocused();
    await car.locator('summary').click();
    // Every map shows the five families.
    for (const family of ['Brain', 'Senses', 'Muscles', 'Nerves', 'Power'])
      await expect(list).toContainText(family);
  });

  test('a page opened from another offers the way back to it (owner, 2026-11-29)', async ({
    page
  }) => {
    await page.goto('/electronics/dc-motor/');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page
      .getByRole('region', { name: 'Lessons on this topic' })
      .getByRole('link', { name: 'Go and stop' })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Go and stop/);
    const back = page.locator('.back a').first();
    await expect(back).toHaveText('← Back to DC motor');
    await back.click();
    await expect(page).toHaveURL(/\/electronics\/dc-motor\/$/);
    // Opened from the lessons list, it says so too.
    await page.goto('/lessons/');
    await page.getByRole('link', { name: 'Go and stop' }).first().click();
    await expect(page.locator('.back a').first()).toHaveText('← Back to Lessons');
    // A page with no back link of its own gets one: the lessons list opened from the menu.
    await page.goto('/electronics/dc-motor/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Lessons' })
      .click();
    await expect(page.locator('.back a').first()).toHaveText('← Back to DC motor');
    await page.locator('.back a').first().click();
    await expect(page).toHaveURL(/\/electronics\/dc-motor\/$/);
    // The same button at the bottom of the page does the same.
    await page.getByRole('link', { name: 'Go and stop' }).first().click();
    await expect(page.locator('.back-bottom a')).toHaveText('← Back to DC motor');
    await page.locator('.back-bottom a').click();
    await expect(page).toHaveURL(/\/electronics\/dc-motor\/$/);
    // Typed straight in, a page keeps its usual link.
    await page.goto('/lessons/p2-motor-01/');
    await expect(page.locator('.back a').first()).toHaveText('← All lessons');
  });

  test('Board care: the topic, then the lesson, before Microcontroller basics (BC-1, BC-2)', async ({
    page
  }) => {
    await page.goto('/electronics/look-after-your-board/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Look after your board');
    await expect(page.getByText('Lithium cells.')).toBeVisible();
    await page.locator('a[href="/lessons/p2-care-01/"]').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Board care: look after your board'
    );
    await expect(page.getByRole('heading', { name: 'Teacher notes' })).toBeVisible();
    await expect(page.locator('a[href="/lessons/p2-mcu-01/"]').first()).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('Meet your board comes after Microcontroller basics (MB-1, MB-9)', async ({ page }) => {
    await page.goto('/lessons/p2-mcu-01/');
    await page.locator('a[href="/lessons/p2-mcu-02/"]').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Meet your board: the micro:bit, front and back'
    );
    await expect(page.getByText('The motor never connects straight to a pin.')).toBeVisible();
    await expect(page.locator('a[href="/electronics/motor-driver/"]').first()).toBeVisible();
    await expect(page.locator('a[href="/lessons/p2-display-01/"]').first()).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('the micro:bit board map: tap a part, then Find it (MB-2, MB-3)', async ({ page }) => {
    await page.goto('/electronics/#map-microbit-board');
    const map = page.locator('details#map-microbit-board');
    await expect(map).toHaveAttribute('open', '');
    const parts = map.locator('ol.parts');
    await expect(parts.getByRole('link', { name: 'The speaker' })).toBeVisible();
    await map.getByRole('button', { name: 'Start Find it' }).click();
    await expect(
      map.getByText('Question 1 of 5: Which part knows the board is being shaken?')
    ).toBeVisible();
    // A wrong part says try again and opens no card.
    await parts.getByRole('link', { name: 'The speaker' }).click();
    await expect(map.getByRole('status')).toHaveText('Not that one. Try again.');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await parts.getByRole('link', { name: /The motion sensor/ }).click();
    await expect(map.getByRole('status')).toHaveText('✓ Right!');
    await expect(map.getByText(/^Question 2 of 5:/)).toBeVisible();
    // The picture's parts answer too.
    await map.locator('.spots a[data-n="6"]').dispatchEvent('click');
    await expect(map.getByText(/^Question 3 of 5:/)).toBeVisible();
    await parts.getByRole('link', { name: /battery socket/ }).click();
    await parts.getByRole('link', { name: /The processor/ }).click();
    await parts.getByRole('link', { name: 'The speaker' }).click();
    await expect(map.getByRole('status')).toHaveText('✓ Right! You found them all.');
    await expect(map.getByRole('button', { name: 'Start Find it' })).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });
});
