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
