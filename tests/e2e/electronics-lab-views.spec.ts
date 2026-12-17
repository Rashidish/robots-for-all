import { expect, test } from './fixtures';

// These tests use every view, so the lab shows everything (guides GD-7: a new device starts at
// stage 1, with one view).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-lab-everything', '1'));
});

// The lab's first view and a lesson's view lock on a 360 px phone (electronics lab EL-16, EL-f2).
test.describe('The lab opens in Breakout; a lesson can lock the view (EL-f2)', () => {
  test('with no view picked yet, the lab opens in the breakout view', async ({ page }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section.getByRole('button', { name: 'Breakout' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(section.getByRole('img', { name: 'Breakout' })).toBeVisible();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toHaveCount(0);
    // EL-13a: the resistor's leg b meets the LED's + leg on the breadboard: a wire, not a label.
    await expect(section.locator('path.join[data-join="r1.b led1.anode"]')).toHaveCount(1);
  });

  test('a lesson locked to the breadboard keeps it there and hides the switch', async ({
    page
  }) => {
    // The learner last used the diagram view: the lesson's lock wins.
    await page.addInitScript(() => localStorage.setItem('rfa-lab-view', 'diagram'));
    await page.goto('/lessons/p2-lab-01/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toBeVisible();
    await expect(section).toContainText('This lesson keeps the lab in the Breadboard view.');
    await expect(section.getByRole('group', { name: 'View' })).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Circuit diagram' })).toHaveCount(0);
  });
});

test.describe('Zoom and landscape (electronics lab EL-22)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('rfa-lab-view', 'board'));
  });

  test('two fingers spread on the breadboard make it bigger, and pinch it back', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    const board = page.getByRole('img', { name: 'Breadboard' });
    await expect(board).toHaveAttribute('width', '100%');
    const touch = (type: string, id: number, x: number, y: number) =>
      board.dispatchEvent(type, {
        pointerId: id,
        pointerType: 'touch',
        isPrimary: id === 1,
        clientX: x,
        clientY: y,
        bubbles: true
      });
    const box = await board.boundingBox();
    const y = (box?.y ?? 0) + 150;
    await touch('pointerdown', 1, 150, y);
    await touch('pointerdown', 2, 200, y);
    await touch('pointermove', 2, 250, y); // 50 px apart, now 100: twice the size
    await expect(board).toHaveAttribute('width', '200%');
    await expect(page.getByRole('button', { name: 'Smaller' })).toBeEnabled();
    await touch('pointermove', 2, 175, y); // 25 px apart: back to the smallest
    await expect(board).toHaveAttribute('width', '100%');
    await touch('pointerup', 1, 150, y);
    await touch('pointerup', 2, 175, y);
    // Bigger goes up in halves to three times the size.
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Bigger' }).click();
    await expect(board).toHaveAttribute('width', '300%');
    await expect(page.getByRole('button', { name: 'Bigger' })).toBeDisabled();
    // The board really is three times as wide on screen, inside its box: the page doesn't scroll sideways.
    const wide = await board.evaluate((el) => ({
      board: el.getBoundingClientRect().width,
      box: el.parentElement?.getBoundingClientRect().width ?? 0,
      page: document.documentElement.scrollWidth
    }));
    expect(wide.board).toBeGreaterThan(wide.box * 2.5);
    expect(wide.page).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Smaller' }).click();
    await expect(board).toHaveAttribute('width', '250%');
  });

  test('with the phone’s larger text the lab and its parts library still fit the screen', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Parts library' }).waitFor();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '130%';
    });
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await width()).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Parts library' }).click();
    const sheet = page.getByRole('dialog');
    const add = sheet.getByRole('button', { name: 'Add Resistor' });
    const box = await add.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    // The resistor has its own picture, not the LED's.
    const row = sheet.locator('li', {
      has: page.getByRole('button', { name: 'Add Resistor' })
    });
    await expect(row.locator('img')).toHaveAttribute('src', '/lab/parts/resistor/picture.svg');
  });

  test('in landscape the board sits beside the tools, with no sideways scroll', async ({
    page
  }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto('/electronics/lab/');
    const tools = page.getByRole('toolbar', { name: 'Parts' });
    const board = page.getByRole('img', { name: 'Breadboard' });
    const [t, b] = [await tools.boundingBox(), await board.boundingBox()];
    expect(b?.x ?? 0).toBeGreaterThan((t?.x ?? 0) + (t?.width ?? 0) - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      740
    );
  });
});
