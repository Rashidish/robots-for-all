// M4 step 2: the Robot tab. The world is driven by the program running on the real MicroPython
// on-screen micro:bit, through robot calls (ADR-0008), and it answers the robot's sensors.
import { expect, test, type Page } from '@playwright/test';
import { openWorld, runProgram } from './fixtures';

// Board care first (board-care BC-3): these lessons open only after Board care.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rfa-board-care-done', '1');
    // The on-screen micro:bit's first-time tour would cover the editor (as in fixtures.ts).
    localStorage.setItem('rfa-guide-tour:sim', '1');
  });
});

const simulator = (page: Page) => page.frameLocator('iframe[title="On-screen micro:bit"]');

async function pressA(page: Page) {
  const a = simulator(page).locator('#ButtonA');
  await a.dispatchEvent('mousedown');
  await page.waitForTimeout(150);
  await a.dispatchEvent('mouseup');
}

test.describe('Robot tab (M4 step 2)', () => {
  test('"Robot that reacts" on the on-screen micro:bit stops inside the dark tunnel', async ({
    page
  }) => {
    await page.goto('/lessons/p2-robot-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    // The lesson names its world (FR-8): the editor opens in the Robot view with it chosen.
    await expect(page.getByRole('button', { name: 'Robot', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('dark-tunnel');
    // The challenge shows in the world, and as the goal in the mission strip (CE-3).
    await expect(
      page.getByTestId('sheet-robot').getByText('Drive into the dark tunnel and stop inside it.')
    ).toBeVisible();
    await expect(page.getByTestId('mission-strip')).toContainText('Drive into the dark tunnel');
    await runProgram(page);
    await expect(simulator(page).locator('#ButtonA')).toBeAttached({ timeout: 15_000 });
    // The program waits for button A, then drives while the light level is above 50.
    // The Monitor (FR-11) shows the light level as a table too, for screen readers.
    await page.locator('.monitor summary').click();
    const light = page.locator('.monitor tr[data-value="light"] td');
    await page.waitForTimeout(1500);
    await pressA(page);
    await expect(light).toHaveText('200', { timeout: 10_000 });
    await expect(page.locator('.monitor tr[data-value="motor_left"] td')).toHaveText('100%');
    await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
      timeout: 20_000
    });
    // The light level fell as the robot went into the tunnel, and the readout names the square.
    await expect(light).toHaveText('20');
    await expect(page.locator('.robot-world .readout')).toContainText('square F3');
    await page.getByLabel('Show the grid').check();
    // The run report is kept on the device, with no personal data.
    const report = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('rfa-run-reports-v1') ?? '{}')
    );
    expect(report['dark-tunnel']).toMatchObject({
      sim: 'rfa-sim/1',
      worldId: 'dark-tunnel',
      status: 'done'
    });
    // Keyboard and screen readers can ask where the robot is (FR-7).
    await page.getByRole('button', { name: 'Where is the robot?' }).click();
    await expect(page.locator('.robot-world [aria-live]')).toContainText('light 20');
  });

  test('the world fits a 360 px phone and answers a whisker program', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'Edit as Python' }).click();
    await page
      .getByLabel('Your MicroPython program')
      .fill(
        [
          'from microbit import *',
          'import rfa_robot',
          'while True:',
          '    if rfa_robot.whisker("left") or rfa_robot.whisker("right"):',
          '        rfa_robot.stop()',
          '        display.show(Image.SAD)',
          '    else:',
          '        rfa_robot.motor("left", 100)',
          '        rfa_robot.motor("right", 100)',
          '    sleep(20)',
          ''
        ].join('\n')
      );
    await openWorld(page);

    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    await page.getByLabel('World', { exact: true }).selectOption('simple-maze');
    const box = await page.locator('.robot-world canvas').boundingBox();
    expect(box?.width ?? 999).toBeLessThanOrEqual(360);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await runProgram(page);
    // Driving east, the whiskers reach the island wall and the program stops both motors.
    await expect(page.locator('.motor')).toHaveText('forward', { timeout: 15_000 });
    await expect(page.locator('.motor')).toHaveText('stop', { timeout: 15_000 });
    await expect(page.locator('.motor-b')).toHaveText('stop');
  });

  test('maze courses: the same maze number draws the same maze; missions are listed', async ({
    page
  }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await openWorld(page);

    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    await page.getByLabel('World', { exact: true }).selectOption('bump-maze');
    const canvas = page.locator('.robot-world canvas');
    const picture = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
    const number = page.getByLabel('Maze number');
    await number.fill('4817');
    await number.press('Enter');
    await number.blur();
    await page.waitForTimeout(300);
    const first = await picture();
    await number.fill('4818');
    await number.blur();
    await page.waitForTimeout(300);
    expect(await picture()).not.toBe(first);
    await number.fill('4817');
    await number.blur();
    await page.waitForTimeout(300);
    expect(await picture()).toBe(first);
    await page.getByLabel('Size').selectOption('6');
    await page.waitForTimeout(300);
    expect(await picture()).not.toBe(first);
    // The mission checklist (FR-17): name and points, not done before a run.
    const finish = page.locator('.missions li[data-mission="finish"]');
    await expect(finish).toContainText('Reach the finish');
    await expect(finish).toHaveAttribute('data-done', 'false');
  });

  test('Print course: true-size A4 pages with a calibration square and a build sheet', async ({
    page
  }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    // The print dialog can't be driven in a test: record that it was asked for.
    await page.evaluate(() => {
      window.print = () => {
        (window as unknown as { printed: boolean }).printed = true;
      };
    });
    await openWorld(page);

    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    await page.getByLabel('World', { exact: true }).selectOption('bump-maze');
    await page.getByLabel('Maze number').fill('4817');
    await page.getByLabel('Maze number').blur();
    await page.getByRole('button', { name: 'Print course' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { printed?: boolean }).printed))
      .toBe(true);
    const pages = page.locator('.print-pages svg');
    // First page + 15 floor tiles + build sheet.
    await expect(pages).toHaveCount(17);
    await expect(pages.first()).toHaveAttribute('width', '210mm');
    await expect(pages.first()).toContainText('This square must measure 100 mm');
    await expect(pages.first()).toContainText('Bump maze 4817 (4 × 4)');
    await expect(pages.last()).toContainText('Build sheet');
    // On screen the pages stay hidden; only the printer sees them.
    await expect(page.locator('.print-pages')).toBeHidden();
  });

  test('"Two motors: turning": A drives both motors forward, B spins', async ({ page }) => {
    await page.goto('/lessons/p2-motor-03/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('open-floor');
    await runProgram(page);
    await expect(simulator(page).locator('#ButtonA')).toBeAttached({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.locator('.monitor summary').click();
    const left = page.locator('.monitor tr[data-value="motor_left"] td');
    const right = page.locator('.monitor tr[data-value="motor_right"] td');
    await pressA(page);
    await expect(left).toHaveText('60%', { timeout: 5_000 });
    await expect(right).toHaveText('60%');
    await expect(left).toHaveText('0%', { timeout: 5_000 });
    const pressB = async () => {
      const b = simulator(page).locator('#ButtonB');
      await b.dispatchEvent('mousedown');
      await page.waitForTimeout(150);
      await b.dispatchEvent('mouseup');
    };
    await pressB();
    await expect(left).toHaveText('60%', { timeout: 5_000 });
    await expect(right).toHaveText('-60%');
  });

  test('"Whisker bumper": the starter feels its way out of the simple maze', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/lessons/p2-whisker-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('simple-maze');
    await runProgram(page);
    await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
      timeout: 60_000
    });
  });

  test('"Follow the line": the starter, built from line-sensor blocks, finishes the line world', async ({
    page
  }) => {
    test.setTimeout(90_000);
    await page.goto('/lessons/p2-line-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('follow-the-line');
    await runProgram(page);
    await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
      timeout: 60_000
    });
  });

  test('"Bump maze": the starter hugs a wall and gets out of the bump maze', async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto('/lessons/p2-maze-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('bump-maze');
    await runProgram(page);
    await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
      timeout: 120_000
    });
  });

  test('"Pen art": A puts the pen down, draws a square and lifts the pen', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/lessons/p2-art-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('art-floor');
    await runProgram(page);
    await expect(simulator(page).locator('#ButtonA')).toBeAttached({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.locator('.monitor summary').click();
    const pen = page.locator('.monitor tr[data-value="pen"] td');
    const left = page.locator('.monitor tr[data-value="motor_left"] td');
    await expect(pen).toHaveText('up');
    await pressA(page);
    await expect(pen).toHaveText('down', { timeout: 5_000 });
    await expect(left).toHaveText('60%');
    // Four sides and four turns take about 8.6 s; then the robot stops and lifts the pen.
    await expect(pen).toHaveText('up', { timeout: 20_000 });
    await expect(left).toHaveText('0%');
  });

  test('"Line maze": the left-hand starter reaches the finish of the line maze', async ({
    page
  }) => {
    test.setTimeout(150_000);
    await page.goto('/lessons/p3-linemaze-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('World', { exact: true })).toHaveValue('line-maze');
    await runProgram(page);
    await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
      timeout: 120_000
    });
  });

  test("switching worlds redraws the canvas in the new world's shape", async ({ page }) => {
    await page.goto('/code/');
    await openWorld(page);

    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    const canvas = page.locator('.robot-world canvas').first();
    const ratio = () => canvas.evaluate((c: HTMLCanvasElement) => c.height / c.width);
    // Rhino Patrol Junior is 4 × 3 cells, Senior 6 × 5: same width on screen, different height.
    await page.getByLabel('World', { exact: true }).selectOption('rhino-patrol-junior');
    await expect.poll(ratio).toBeCloseTo(3 / 4, 2);
    await page.getByLabel('World', { exact: true }).selectOption('rhino-patrol-senior');
    await expect.poll(ratio).toBeCloseTo(5 / 6, 2);
  });

  test('Season 1 courses are grouped in the picker and show the season badge', async ({ page }) => {
    await page.goto('/code/');
    await openWorld(page);

    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    const picker = page.getByLabel('World', { exact: true });
    const group = picker.locator('optgroup[label="Season 1: Rhino Patrol"] option');
    await expect(group).toHaveText([
      'Rhino Patrol Junior (Grade 3–4)',
      'Rhino Patrol (Grade 5–6)',
      'Rhino Patrol Senior (Grade 7–9)'
    ]);
    // A world outside the season has no banner; a season course has the badge and its state.
    await expect(page.locator('.robot-world .season')).toHaveCount(0);
    await picker.selectOption('rhino-patrol-senior');
    const banner = page.locator('.robot-world .season');
    await expect(banner).toContainText('Season 1: Rhino Patrol');
    await expect(banner).toContainText(/This season|Starts soon|Past season/);
    await expect
      .poll(() => banner.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
  });
});
