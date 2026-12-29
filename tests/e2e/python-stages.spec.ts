// The Python pathway's editor modes (python-pathway PY-2) on a 360 px phone: a lesson's starter
// program opened with stage 1 shows the Python beside the blocks; stage 2 types Python with the
// blocks kept as a picture; stages 3 and 4 are Python only.
import { expect, test, type Page } from '@playwright/test';
import { openRobotWorld, sim } from './fixtures';

// Board care first (board-care BC-3): these lessons open only after Board care.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-board-care-done', '1'));
});

async function openAt(page: Page, stage: number) {
  await page.goto('/lessons/p2-art-01/');
  const href = await page
    .getByRole('link', { name: 'Open the starter program in the code editor' })
    .getAttribute('href');
  // Pen art's link carries its robot world; the stage comes last, as a Python lesson's link would.
  await page.goto(`${href ?? ''}&stage=${stage}`);
  await expect(page.locator('.blocklySvg').first()).toBeAttached();
}

test('stage 1 (Read): the blocks and the Python they make, together', async ({ page }) => {
  await openAt(page, 1);
  await expect(page.getByText(/stage 1 \(Read\)/)).toBeVisible();
  await expect(page.locator('#panel-blocks')).toBeVisible();
  await expect(page.locator('#panel-python pre')).toContainText('from microbit import');
  await expect(page.getByRole('button', { name: 'Edit as Python' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/python-stage-1-360.png' });
});

test('stage 2 (Edit): typed Python, the blocks only a picture', async ({ page }) => {
  await openAt(page, 2);
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toBeVisible();
  await expect(code).toHaveValue(/from microbit import/);
  await expect(page.getByRole('button', { name: 'Back to blocks' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Blocks' }).click();
  await expect(page.getByText('These blocks show the program you started from.')).toBeVisible();
  // Still typed Python: going to the blocks didn't switch it back.
  await page.getByRole('tab', { name: 'Python' }).click();
  await expect(code).toBeVisible();
});

test('stage 3 (Write): Python only, kept when the program is opened again', async ({ page }) => {
  await openAt(page, 3);
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  await expect(page.getByLabel('Your MicroPython program')).toBeVisible();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText(/stage 3 \(Write\)/)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the code keyboard bar types keys, indents and finishes words (PY-3)', async ({ page }) => {
  await openAt(page, 3);
  const code = page.getByLabel('Your MicroPython program');
  await code.fill('from microbit import *\n');
  await code.press('End');
  await page.keyboard.press('Control+End');
  const keys = page.getByRole('toolbar', { name: 'Code keys' });
  await keys.getByRole('button', { name: 'while True:' }).click();
  await page.keyboard.type('disp');
  await page
    .getByRole('group', { name: 'Finish the word' })
    .getByRole('button', { name: 'display.scroll()' })
    .click();
  await keys.getByRole('button', { name: '""' }).click();
  await page.keyboard.type('Hi');
  await expect(code).toHaveValue('from microbit import *\nwhile True:\n    display.scroll("Hi")');
  await keys.getByRole('button', { name: 'Un-indent' }).click();
  await expect(code).toHaveValue('from microbit import *\nwhile True:\ndisplay.scroll("Hi")');
  await keys.getByRole('button', { name: 'Indent', exact: true }).click();
  await expect(code).toHaveValue('from microbit import *\nwhile True:\n    display.scroll("Hi")');
  // Line numbers beside the code; the bar scrolls sideways, never the page.
  await expect(page.locator('.gutter span')).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'test-results/python-keys-360.png' });
});

test('a mistake is found before running, and an error is said in words (PY-4)', async ({
  page
}) => {
  await openAt(page, 3);
  const code = page.getByLabel('Your MicroPython program');
  await code.fill('from microbit import *\nwhile True\n    display.show(1)\n');
  // Shown once typing pauses, on the right line.
  await expect(page.locator('#python-problem')).toHaveText(
    'Line 2: Lines starting with if, else, while, for or def end with a colon (:).'
  );
  // Run doesn't start the program; it says why.
  await page.getByRole('button', { name: 'Run', exact: true }).first().click();
  await expect(page.locator('.sim-problem').first()).toContainText('Line 2: Lines starting with');
  await page.screenshot({ path: 'test-results/python-check-360.png' });

  // A mistake only the micro:bit finds comes back in words too.
  await code.fill('from microbit import *\nx = 1\ndisplay.show(zzz)\n');
  await expect(page.locator('#python-problem')).toBeEmpty();
  await page
    .getByRole('button', { name: /^(Run|Restart)$/ })
    .first()
    .click();
  await expect(page.locator('.sim-problem').first()).toHaveText(
    "Line 3: Python doesn't know the name zzz. Check its spelling and capitals, and that it is made before this line.",
    { timeout: 20_000 }
  );
});

test('a lesson’s checks tick as the program does them (PY-5)', async ({ page }) => {
  await page.goto('/lessons/p2-line-01/');
  const lessonLink = await page
    .getByRole('link', { name: 'Open the starter program in the code editor' })
    .getAttribute('href');
  expect(lessonLink).toMatch(/&checks=runs\.goal$/);

  // A link with a number check, as a dice lesson would give.
  await page.goto('/lessons/p2-art-01/');
  const href = await page
    .getByRole('link', { name: 'Open the starter program in the code editor' })
    .getAttribute('href');
  await page.goto(`${href ?? ''}&stage=3&checks=runs.number-1-6`);
  const checks = (await openRobotWorld(page)).getByRole('region', { name: 'Checks' });
  await expect(checks.getByRole('listitem')).toHaveText([
    /It runs without an error\s*not yet/,
    /The display shows a number: 1–6\s*not yet/
  ]);
  await page
    .getByLabel('Your MicroPython program')
    .fill('from microbit import *\ndisplay.show(4)\n');
  await page
    .getByRole('button', { name: /^(Run|Restart)$/ })
    .first()
    .click();
  await expect(checks.getByRole('listitem').nth(1)).toContainText('passed', { timeout: 10_000 });
  await expect(checks.getByRole('listitem').nth(0)).toContainText('passed', { timeout: 10_000 });
  await expect(checks.getByRole('status')).toHaveText('All checks passed!');
  await checks.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/python-checks-360.png' });

  // A number out of range doesn't tick; Run starts the ticks again.
  await page
    .getByLabel('Your MicroPython program')
    .fill('from microbit import *\ndisplay.show(9)\n');
  await page
    .getByRole('button', { name: /^(Run|Restart)$/ })
    .first()
    .click();
  await expect(checks.getByRole('listitem').nth(0)).toContainText('passed', { timeout: 10_000 });
  await expect(checks.getByRole('listitem').nth(1)).toContainText('not yet');
});

test('a stage 1 lesson opens the editor in Read with its check (PY-c)', async ({ page }) => {
  await page.goto('/lessons/p2-python-01/');
  const link = page.getByRole('link', { name: 'Open the starter program in the code editor' });
  await expect(link).toHaveAttribute('href', /&stage=1&checks=runs$/);
  await link.click();
  await expect(page.getByText(/stage 1 \(Read\)/)).toBeVisible();
  await expect(page.locator('#panel-python pre')).toContainText('display.scroll("Hi!")');
  await expect((await openRobotWorld(page)).getByRole('region', { name: 'Checks' })).toContainText(
    'It runs without an error'
  );
});

test('the dice lesson: a scrolling number is not a shown number (PY-c2)', async ({ page }) => {
  await page.goto('/lessons/p2-python-06/');
  await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
  await expect(page.getByText(/stage 2 \(Edit\)/)).toBeVisible();
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue(/display\.scroll\(_number\(roll\)\)/);
  const checks = (await openRobotWorld(page)).getByRole('region', { name: 'Checks' });
  const microbit = (await sim(page)).frameLocator('iframe[title="On-screen micro:bit"]');
  await page.getByRole('button', { name: 'Run', exact: true }).first().click();
  await expect(checks.getByRole('listitem').nth(0)).toContainText('passed', { timeout: 10_000 });
  await microbit.locator('#ButtonA').click();
  await page.waitForTimeout(2500);
  await expect(checks.getByRole('listitem').nth(1)).toContainText('not yet');

  // Shown, not scrolled: the number check ticks.
  await code.fill(
    (await code.inputValue()).replace('display.scroll(_number(roll))', 'display.show(roll)')
  );
  await page
    .getByRole('button', { name: /^(Run|Restart)$/ })
    .first()
    .click();
  await expect(checks.getByRole('listitem').nth(0)).toContainText('passed', { timeout: 10_000 });
  await microbit.locator('#ButtonA').click();
  await expect(checks.getByRole('listitem').nth(1)).toContainText('passed', { timeout: 5_000 });
});

test('a stage 3 lesson starts from a near-empty file and the written robot reaches its goal (PY-c3)', async ({
  page
}) => {
  await page.goto('/lessons/p2-python-11/');
  const link = page.getByRole('link', { name: 'Open the starter program in the code editor' });
  await expect(link).toHaveAttribute('href', /&stage=3&checks=runs\.goal$/);
  await link.click();
  await expect(page.getByText(/stage 3 \(Write\)/)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue('from microbit import *\nimport rfa_robot\n\n# 1\n\n# 2\n\n# 3\n');
  await code.fill(
    [
      'from microbit import *',
      'import rfa_robot',
      '',
      'rfa_robot.motor("left", 100)',
      'sleep(1000)',
      'rfa_robot.stop()',
      'sleep(500)',
      'rfa_robot.motor("left", -100)',
      'sleep(1000)',
      'rfa_robot.stop()',
      ''
    ].join('\n')
  );
  const checks = (await openRobotWorld(page)).getByRole('region', { name: 'Checks' });
  await page.getByRole('button', { name: 'Run', exact: true }).first().click();
  await expect(checks.getByRole('listitem').nth(0)).toContainText('passed', { timeout: 10_000 });
  await expect(checks.getByRole('listitem').nth(1)).toContainText('passed', { timeout: 15_000 });
});

test('a stage 4 lesson opens two empty micro:bit files to build from (PY-c4)', async ({ page }) => {
  await page.goto('/lessons/p3-python-02/');
  const link = page.getByRole('link', { name: 'Open the starter program in the code editor' });
  await expect(link).toHaveAttribute('href', /&stage=4&checks=runs$/);
  await link.click();
  await expect(page.getByText(/stage 4 \(Build\)/)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Blocks' })).toBeHidden();
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue('from microbit import *\nimport radio\n\n');
  await page.getByRole('button', { name: 'micro:bit 2', exact: true }).click();
  await expect(code).toHaveValue('from microbit import *\nimport radio\n\n');
  await expect((await openRobotWorld(page)).getByRole('region', { name: 'Checks' })).toContainText(
    'It runs without an error'
  );
});
