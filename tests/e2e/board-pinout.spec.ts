// Meet your board MB-a3 (board-care spec MB-6, MB-8): the A5 pinout card, and the Junior picture
// version after Board care at the top of the Junior Code tile.
import { expect, test } from './fixtures';

test('the pinout card shows the board, the key to every number and the pins', async ({ page }) => {
  await page.goto('/electronics/#map-microbit-board');
  await page.locator('details#map-microbit-board').getByTestId('pinout-card-link').click();
  await expect(page).toHaveURL(/\/electronics\/maps\/microbit-board\/card\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pinout card' })).toBeVisible();
  await expect(page.getByTestId('pinout-key').locator('li')).toHaveCount(15);
  await expect(page.getByTestId('pinout-key').locator('li').first()).toContainText('LED grid');
  await expect(page.getByTestId('pinout-pins').locator('span')).toHaveText([
    '0',
    '1',
    '2',
    '3V',
    'GND'
  ]);
  await expect(page.getByRole('button', { name: 'Print the pinout card' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  await page.goto('/lessons/p2-mcu-02/');
  await expect(page.getByRole('link', { name: 'pinout card' })).toHaveAttribute(
    'href',
    '/electronics/maps/microbit-board/card/'
  );
});

test('the Pico and ESP32 cards come from their controller profiles (MB-7)', async ({ page }) => {
  await page.goto('/electronics/maps/microbit-board/card/');
  await page
    .getByTestId('pinout-others')
    .getByRole('link', { name: 'ESP32 development board' })
    .click();
  await expect(page).toHaveURL(/\/electronics\/boards\/esp32\/card\/$/);
  const card = page.getByTestId('board-card');
  await expect(card.getByRole('heading', { name: 'ESP32 development board' })).toBeVisible();
  await expect(page.getByTestId('board-card-volts')).toContainText('3.3 V');
  await expect(card.locator('tr[data-pin="GPIO0"]')).toContainText('Use with care');
  await expect(card.locator('tr[data-pin="GPIO4"]')).toContainText('feel a touch');
  await expect(page.getByRole('button', { name: 'Print the pinout card' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  await page.goto('/electronics/boards/pico/card/');
  await expect(page.getByTestId('board-card').getByRole('heading')).toHaveText('Raspberry Pi Pico');
});

test('Junior Code shows Meet your board after Board care', async ({ page }) => {
  await page.goto('/junior/code/');
  const board = page.getByTestId('junior-board');
  await expect(board.getByText('Meet your board')).toBeVisible();
  await expect(board.locator('li')).toHaveText([
    'These are the buttons',
    'These are the lights',
    'Shake it and it knows'
  ]);
  const order = await page.evaluate(() => {
    const care = document.querySelector('[data-testid="junior-care"]');
    const next = document.querySelector('[data-testid="junior-board"]');
    return care && next ? care.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
  });
  expect(order).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the Pico and ESP32 maps link to their pinout cards and back (MB-b3b)', async ({ page }) => {
  for (const [map, board] of [
    ['pico-board', 'pico'],
    ['esp-board', 'esp32']
  ] as const) {
    await page.goto(`/electronics/#map-${map}`);
    const details = page.locator(`details#map-${map}`);
    if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
    await expect(details.locator('figure svg text', { hasText: /^[A-Za-z]/ })).toHaveCount(0);
    await expect(details.locator('ol.parts li').first()).toBeVisible();
    await details.getByTestId('pinout-card-link').click();
    await expect(page).toHaveURL(new RegExp(`/electronics/boards/${board}/card/$`));
    await page.getByTestId('board-map-link').click();
    await expect(page).toHaveURL(new RegExp(`/electronics/#map-${map}$`));
  }
});

test('Meet your board for the Pico and the ESP32 opens each board map (MB-b3b2)', async ({
  page
}) => {
  for (const [lesson, map] of [
    ['p2-mcu-03', 'pico-board'],
    ['p2-mcu-04', 'esp-board']
  ] as const) {
    await page.goto(`/lessons/${lesson}/`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Meet your board');
    await page.locator(`a[href$="/electronics/#map-${map}"]`).first().click();
    await expect(page.locator(`details#map-${map}`)).toBeVisible();
  }
});
