import type { Locator, Page } from '@playwright/test';
import { test, expect, runProgram } from './fixtures';

// The code editor redesign, Slice 2 (CE-R2): tap to add with the gold ring and the long-press menu
// (CE-11), the send-to-micro:bit sheet (CE-10), the mission strip (CE-3), Bona's tip (CE-7) and
// the lesson-only blocks filter (CE-6). On a 360 px phone.

const ready = (page: Page) =>
  expect(page.locator('[data-testid="code-editor"][data-ready]')).toBeAttached({
    timeout: 15_000
  });

/** A block in the program, by the words on it. */
const programBlock = (page: Page, words: string) =>
  page
    .locator('svg.blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas g.blocklyDraggable')
    .filter({ has: page.locator(`.blocklyText:text-is("${words}")`) })
    .last();

/** Taps a block in the open drawer, by its first words (near its top left, not in a loop's mouth). */
async function tapInDrawer(page: Page, words: string, nth = 0) {
  const block = page
    .locator('.blocklyFlyout .blocklyBlockCanvas > g.blocklyDraggable')
    .filter({ has: page.locator(`.blocklyText:text-is("${words}")`) })
    .nth(nth);
  await expect(block).toBeVisible();
  await block.click({ position: { x: 14, y: 12 } });
}

async function openChip(page: Page, name: string) {
  await page.locator('.drawer-bar').getByRole('button', { name, exact: true }).click();
  await expect(page.getByTestId('block-drawer')).toBeVisible();
}

/** Finds blocks with the drawer's search (a long category's blocks are below the fold). */
async function searchDrawer(page: Page, words: string) {
  await page
    .locator('.drawer-bar')
    .getByRole('button', { name: 'Search blocks', exact: true })
    .click();
  await page.getByTestId('block-drawer').getByRole('searchbox').fill(words);
}

/** The Python the blocks make, line by line. */
async function pythonLines(page: Page): Promise<string[]> {
  await page.getByRole('tab', { name: 'Python' }).click();
  const text = (await page.locator('#panel-python code').textContent()) ?? '';
  await page.getByRole('tab', { name: 'Blocks' }).click();
  return text.split('\n');
}

/** The block with the gold ring: new blocks go after it. */
const selected = (page: Page): Locator =>
  page.locator('svg.blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas .rfaPicked');

test.describe('tap to add (CE-11)', () => {
  test('the five blocks of the square program, added by tapping, each after the last', async ({
    page
  }) => {
    await page.goto('/code/');
    await ready(page);
    // Tap "on start": it is selected, with the gold ring.
    await programBlock(page, 'on start').click({ position: { x: 30, y: 14 } });
    await expect(selected(page)).toBeAttached();
    expect(
      await selected(page).evaluate(
        (g) => getComputedStyle(g.querySelector(':scope > .blocklyPath') as Element).stroke
      )
    ).toBe('rgb(247, 193, 26)'); // gold #F7C11A
    // A chip, or the search, then the block to tap.
    const steps: [string, string, number][] = [
      ['Loops', 'repeat', 0],
      ['Motors', 'motor', 0],
      ['?pause', 'pause (ms)', 0],
      ['Motors', 'motor', 2],
      ['?pause', 'pause (ms)', 0]
    ];
    for (const [chip, words, nth] of steps) {
      if (chip.startsWith('?')) await searchDrawer(page, chip.slice(1));
      else await openChip(page, chip);
      await tapInDrawer(page, words, nth);
      // The drawer closes and the new block is the selected one.
      await expect(page.getByTestId('block-drawer')).toBeHidden();
      await expect(selected(page)).toHaveCount(1);
      const type = { repeat: 'rfa_repeat', motor: 'rfa_motor' }[words] ?? 'rfa_pause';
      await expect(selected(page)).toHaveClass(new RegExp(`\\b${type}\\b`));
    }
    // Blocks are at least 44 px tall on phones.
    const box = await selected(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // The loop is inside on start, the four blocks inside the loop, nothing loose.
    const lines = (await pythonLines(page)).filter((l) => l.trim());
    const loop = lines.findIndex((l) => /for .* in range\(4\):/.test(l));
    expect(loop).toBeGreaterThanOrEqual(0);
    const inLoop = lines.slice(loop + 1, loop + 5);
    expect(inLoop.every((l) => /^ {4}\S/.test(l))).toBe(true);
    expect(inLoop.filter((l) => l.includes('sleep(100)'))).toHaveLength(2);
    expect(lines[loop + 5]).toBe('while True:');
    // Undo takes the last tap back in one step.
    await page.getByRole('button', { name: 'Undo' }).click();
    const after = (await pythonLines(page)).filter((l) => l.includes('sleep(100)'));
    expect(after).toHaveLength(1);
  });

  test('dragging from the drawer still works', async ({ page }) => {
    await page.goto('/code/');
    await ready(page);
    const before = await page
      .locator('svg.blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas > g.blocklyDraggable')
      .count();
    await searchDrawer(page, 'pause');
    const block = page
      .locator('.blocklyFlyout .blocklyBlockCanvas > g.blocklyDraggable')
      .filter({ has: page.locator('.blocklyText:text-is("pause (ms)")') })
      .first();
    const from = await block.boundingBox();
    if (!from) throw new Error('no block');
    await page.mouse.move(from.x + 12, from.y + 12);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y - 120, { steps: 8 });
    await page.mouse.move(from.x + 60, 260, { steps: 8 });
    await page.mouse.up();
    await expect(
      page.locator('svg.blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas > g.blocklyDraggable')
    ).toHaveCount(before + 1);
  });

  test('a long press opens Duplicate, Delete, Move up and Move down', async ({ page }) => {
    await page.goto('/code/');
    await ready(page);
    await programBlock(page, 'on start').click({ position: { x: 30, y: 14 } });
    await openChip(page, 'Motors');
    await tapInDrawer(page, 'motor', 0);
    await searchDrawer(page, 'pause');
    await tapInDrawer(page, 'pause (ms)');
    // Long press on the pause block.
    const pause = programBlock(page, 'pause (ms)');
    const box = await pause.boundingBox();
    if (!box) throw new Error('no block');
    await page.mouse.move(box.x + 16, box.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    const menu = page.getByRole('menu', { name: 'What to do with this block' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Move down' })).toBeDisabled();
    await menu.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(menu).toBeHidden();
    let sleep = (await pythonLines(page)).filter((l) => /^(sleep|rfa_robot)/.test(l));
    expect(sleep[0]).toContain('sleep(');
    // Duplicate puts a copy straight after it; Delete takes one away again.
    const again = await programBlock(page, 'pause (ms)').boundingBox();
    if (!again) throw new Error('no block');
    await page.mouse.move(again.x + 16, again.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await menu.getByRole('menuitem', { name: 'Duplicate' }).click();
    sleep = (await pythonLines(page)).filter((l) => l.startsWith('sleep('));
    expect(sleep).toHaveLength(2);
    const copy = await programBlock(page, 'pause (ms)').boundingBox();
    if (!copy) throw new Error('no block');
    await page.mouse.move(copy.x + 16, copy.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await menu.getByRole('menuitem', { name: 'Delete' }).click();
    sleep = (await pythonLines(page)).filter((l) => l.startsWith('sleep('));
    expect(sleep).toHaveLength(1);
  });
});

test.describe('send to micro:bit (CE-10)', () => {
  test('four steps; when no micro:bit is chosen, plain words and the .hex instead', async ({
    page
  }) => {
    // A pretend WebUSB: the browser's list closes with nothing chosen.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'usb', {
        value: {
          getDevices: async () => [],
          requestDevice: async () => {
            throw new DOMException('No device selected.', 'NotFoundError');
          },
          addEventListener: () => undefined,
          removeEventListener: () => undefined
        }
      });
    });
    await page.goto('/code/');
    await ready(page);
    await page.getByTestId('toolbar-send').click();
    const sheet = page.getByTestId('sheet-send');
    await expect(sheet.getByRole('dialog', { name: 'Send to your micro:bit' })).toBeVisible();
    await expect(sheet.locator('li[data-step="plug"]')).toHaveAttribute('aria-current', 'step');
    const go = sheet.getByTestId('send-go');
    await expect(go).toHaveText("It's plugged in");
    await go.click();
    await expect(sheet.locator('li[data-step="plug"]')).toHaveAttribute('data-done', 'true');
    await expect(go).toHaveText('Connect');
    await go.click();
    await expect(sheet.getByTestId('send-error')).toHaveText(
      'No micro:bit was chosen. Check the cable is in, tap Try again and choose your micro:bit in the list.'
    );
    await expect(go).toHaveText('Try again');
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      sheet.getByRole('button', { name: 'Download .hex instead' }).click()
    ]);
    expect(file.suggestedFilename()).toMatch(/\.hex$/);
    // Esc closes it.
    await page.keyboard.press('Escape');
    await expect(sheet.getByRole('dialog')).toBeHidden();
  });
});

test.describe('from a lesson: the mission strip, Bona and its own blocks (CE-3, CE-6, CE-7)', () => {
  async function openLesson(page: Page) {
    await page.goto('/lessons/p2-line-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await ready(page);
  }

  test('the goal and the checks as pills, ticked as they pass', async ({ page }) => {
    await page.goto('/code/');
    await ready(page);
    // Not from a lesson: no strip.
    await expect(page.getByTestId('mission-strip')).toHaveCount(0);
    await openLesson(page);
    const strip = page.getByTestId('mission-strip');
    await expect(strip).toContainText('Follow the black line all the way to the finish.');
    const pills = strip.locator('.pill');
    await expect(pills).toHaveCount(2);
    await expect(pills.nth(0)).toContainText('Runs');
    await expect(pills.nth(1)).toContainText('Reaches the goal');
    await expect(pills.nth(0)).toHaveAttribute('data-done', 'false');
    const box = await strip.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(52);
    await runProgram(page);
    await expect(strip.locator('.pill[data-check="runs"]')).toHaveAttribute('data-done', 'true', {
      timeout: 20_000
    });
    await expect(strip.locator('.pill[data-check="runs"]')).toHaveCSS(
      'background-color',
      'rgb(8, 126, 139)'
    );
    // It stays with the program when the page opens again.
    await page.reload();
    await ready(page);
    await expect(page.getByTestId('mission-strip')).toContainText('Follow the black line');
  });

  test("only the lesson's categories and blocks first; Show all brings the rest", async ({
    page
  }) => {
    await page.goto('/code/');
    await ready(page);
    const chips = page.locator('.drawer-bar .chip');
    const every = await chips.count();
    await openLesson(page);
    // Its robot world opened with it: back to the blocks.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('focus-all')).toBeVisible();
    const few = await chips.count();
    expect(few).toBeLessThan(every);
    await expect(page.locator('.drawer-bar').getByRole('button', { name: 'Music' })).toHaveCount(0);
    await page.getByTestId('focus-all').click();
    await expect(page.getByTestId('focus-all')).toHaveCount(0);
    await expect(page.locator('.drawer-bar').getByRole('button', { name: 'Music' })).toBeVisible();
  });

  test("Bona's tip when the program can't run because of a mistake", async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openLesson(page);
    await expect(page.getByTestId('bona-toast')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'Edit as Python' }).click();
    await page
      .getByLabel('Your MicroPython program')
      .fill(['from microbit import *', 'while True', '    sleep(20)', ''].join('\n'));
    await runProgram(page);
    const toast = page.getByTestId('bona-toast');
    await expect(toast).toHaveText(
      "Bona's tip: Line 2: Lines starting with if, else, while, for or def end with a colon (:)."
    );
    // Bona herself, with the shared entrance (CHAR-ENT), beside the words.
    await expect(toast.locator('[data-char-ent="bona-tip"] svg .bona-eye')).toHaveCount(1);
    await toast.getByRole('button', { name: "Close Bona's tip" }).click();
    await expect(toast).toHaveCount(0);
  });
});
