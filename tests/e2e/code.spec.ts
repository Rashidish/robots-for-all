// M3 code editor journeys (spec §3, §9): blocks under our strict CSP on phones and computers,
// Python view, saving, program files, .hex download, WebUSB permission and offline use.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { devices, type Page } from '@playwright/test';
import { test, expect, waitForServiceWorker, openMore, runProgram, openWorld } from './fixtures';

const CODE = '/code/';

const heartFile = JSON.stringify({
  format: 'robot-for-all-program',
  version: 1,
  name: 'Heart test',
  program: {
    version: 1,
    handlers: [
      {
        type: 'forever',
        body: [
          { type: 'show_icon', icon: 'HEART' },
          { type: 'pause', ms: { type: 'number', value: 500 } }
        ]
      }
    ]
  }
});

async function openEditor(page: Page) {
  await page.goto(CODE);
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
}

async function importHeart(page: Page) {
  await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
  await page.getByLabel('Open a file').setInputFiles({
    name: 'heart.rfa.json',
    mimeType: 'application/json',
    buffer: Buffer.from(heartFile)
  });
}

test.describe('code editor (M3)', () => {
  test('opens with MakeCode-style categories and an "on start" and "forever" block', async ({
    page
  }) => {
    await openEditor(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Code editor');
    // The drawer bar (code editor redesign CE-6): a chip per category, Advanced's own included.
    const bar = page.getByRole('group', { name: 'Blocks to add' });
    for (const category of [
      'Basic',
      'Input',
      'Music',
      'LED',
      'Radio',
      'Loops',
      'Logic',
      'Variables',
      'Math',
      'Motors',
      'Extensions',
      'Functions'
    ]) {
      await expect(bar.getByRole('button', { name: category, exact: true })).toBeAttached();
    }
    await expect(
      page.locator('.blocklyWorkspace .blocklyText', { hasText: 'on start' }).first()
    ).toBeVisible();
    await expect(
      page.locator('.blocklyWorkspace .blocklyText', { hasText: 'forever' }).first()
    ).toBeVisible();
    await page.locator('[data-chip="basic"]').click();
    await expect(
      page.locator('.blocklyFlyout .blocklyText', { hasText: 'show icon' })
    ).toBeVisible();
    // The drawer shows the blocks at full size, and closes with its ✕.
    await expect(page.getByTestId('block-drawer')).toBeVisible();
    await page.getByTestId('drawer-close').click();
    await expect(page.getByTestId('block-drawer')).toBeHidden();
  });

  test('a program file opens, shows its Python, and is still there after a reload', async ({
    page
  }) => {
    await openEditor(page);
    await importHeart(page);
    await expect(page.getByLabel('Program name')).toHaveValue('Heart test');
    await page.getByRole('tab', { name: 'Python' }).click();
    await expect(page.locator('#panel-python code')).toContainText('display.show(Image.HEART)');
    await expect(page.locator('#panel-python code')).toContainText('sleep(500)');
    await page.reload();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await expect(page.getByLabel('Program name')).toHaveValue('Heart test');
    await page.getByRole('tab', { name: 'Python' }).click();
    await expect(page.locator('#panel-python code')).toContainText('display.show(Image.HEART)');
  });

  test('a Phase 2 lesson opens its starter program in the editor', async ({ page }) => {
    for (const [id, name, python] of [
      ['p2-display-01', 'Blink a heart', 'display.show(Image.HEART)'],
      ['p2-motor-02', 'Forward, stop, reverse', 'rfa_robot.motor("left", -100)'],
      ['p2-robot-01', 'Robot that reacts', 'accelerometer.was_gesture("shake")']
    ] as const) {
      await page.goto(`/lessons/${id}/`);
      await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
      await expect(page.locator('.blocklySvg').first()).toBeVisible();
      await expect(page.getByLabel('Program name')).toHaveValue(name);
      expect(page.url()).not.toContain('#open=');
      await page.getByRole('tab', { name: 'Python' }).click();
      await expect(page.locator('#panel-python code')).toContainText(python);
    }
    // Opening the same lesson again makes a second copy with its own name.
    await page.goto('/lessons/p2-display-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.getByLabel('Program name')).toHaveValue('Blink a heart 2');
  });

  test('a file that is not a program is refused', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    await page.getByLabel('Open a file').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"x":1}')
    });
    await expect(page.locator('p.status')).toHaveText("That file isn't a Robots For All program.");
  });

  test('My programs lists, saves to file and starts new programs', async ({ page }) => {
    await openEditor(page);
    await importHeart(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const dialog = page.getByRole('dialog', { name: 'My programs' });
    await expect(dialog.getByText('Heart test')).toBeVisible();
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Save to file' }).click()
    ]);
    expect(file.suggestedFilename()).toBe('Heart-test.rfa.json');
    const saved = JSON.parse(readFileSync((await file.path()) ?? '', 'utf8')) as { format: string };
    expect(saved.format).toBe('robot-for-all-program');
    page.once('dialog', (prompt) => void prompt.accept('Robot dance'));
    await dialog.getByRole('button', { name: 'New' }).click();
    await expect(page.getByLabel('Program name')).toHaveValue('Robot dance');
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    // The first empty program, the opened file, and the new one.
    await expect(dialog.getByRole('listitem')).toHaveCount(3);
  });

  // Blockly's CSS differs slightly between phones/Apple devices and other computers, so check
  // both: a desktop hash was missing at first and the editor rendered black on Windows.
  const browsers = [
    { name: 'phone', options: { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } } },
    {
      name: 'Windows desktop',
      options: {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        viewport: { width: 1366, height: 768 },
        isMobile: false,
        hasTouch: false
      }
    }
  ];

  for (const { name, options } of browsers) {
    test(`Blockly's generated styles are allowed by exact hash (${name})`, async ({ browser }) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const response = await page.goto(CODE);
      const policy = (await response?.headerValue('content-security-policy')) ?? '';
      await expect(page.locator('.blocklySvg').first()).toBeVisible();
      await page.locator('[data-chip="basic"]').click();
      const styles = await page.evaluate(() =>
        [...document.querySelectorAll('style')].map((s) => s.textContent ?? '')
      );
      const hashes = styles.map(
        (css) => `'sha256-${createHash('sha256').update(css).digest('base64')}'`
      );
      expect(hashes.length, 'Blockly should add its stylesheets').toBeGreaterThan(0);
      const missing = hashes.filter((h) => !policy.includes(h));
      // If Blockly changes its CSS (e.g. after an upgrade), copy these into /code/* in _headers.
      expect(missing, `add to style-src for /code/*: ${missing.join(' ')}`).toEqual([]);
      await context.close();
    });

    test(`the editor is never wider than the screen (${name})`, async ({ browser }) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await page.goto(CODE);
      await expect(page.locator('.blocklySvg').first()).toBeVisible();
      for (const summary of await page.locator('details.sensors summary').all())
        await summary.click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await context.close();
    });

    test(`the blocks never cover the buttons (${name})`, async ({ browser }) => {
      const context = await browser.newContext(options);
      // A new context skips the fixtures: mark the simulator's first-time tour seen (GD-d1b).
      await context.addInitScript(() => localStorage.setItem('rfa-guide-tour:sim', '1'));
      const page = await context.newPage();
      await page.goto(CODE);
      await expect(page.locator('.blocklySvg').first()).toBeVisible();
      const onTop = (el: Element) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return at === el || el.contains(at);
      };
      // Run, Undo, Redo and the toolbar are on screen without scrolling, never under the blocks.
      for (const button of [
        page.getByTestId('run'),
        page.getByRole('button', { name: 'Undo' }),
        page.getByRole('button', { name: 'Redo' }),
        page.getByTestId('toolbar-more')
      ]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(await button.evaluate(onTop), 'covered').toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        await page.evaluate(() => innerHeight)
      );
      const more = await openMore(page);
      for (const label of ['Download .hex', 'Send to micro:bit', 'My programs']) {
        const button = more.getByRole('button', { name: label });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 0.9 });
        expect(await button.evaluate(onTop), `${label} is covered`).toBe(true);
      }
      await context.close();
    });
  }

  test('WebUSB is allowed on this page only', async ({ page }) => {
    const response = await page.goto(CODE);
    expect(await response?.headerValue('permissions-policy')).toContain('usb=(self)');
    await expect(page.getByRole('button', { name: 'Send to micro:bit' })).toBeVisible();
    const home = await page.goto('/');
    expect(await home?.headerValue('permissions-policy')).toContain('usb=()');
  });

  test('Download .hex gives a universal hex named after the program', async ({ page }) => {
    await openEditor(page);
    await importHeart(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (await openMore(page)).getByRole('button', { name: 'Download .hex' }).click()
    ]);
    expect(download.suggestedFilename()).toBe('Heart-test.hex');
    await expect(page.locator('p.status')).toContainText('Downloaded');
    const hex = readFileSync((await download.path()) ?? '', 'utf8');
    expect(hex).toMatch(/^:0400000A/m);
    expect(hex.length).toBeGreaterThan(1_000_000);
  });

  test('works offline after the first visit, including Download .hex', async ({
    page,
    context
  }) => {
    await page.goto(CODE);
    await waitForServiceWorker(page);
    await page.reload();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    // The first download stores the firmware.
    await Promise.all([
      page.waitForEvent('download'),
      (await openMore(page)).getByRole('button', { name: 'Download .hex' }).click()
    ]);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await Promise.all([
      page.waitForEvent('download'),
      (await openMore(page)).getByRole('button', { name: 'Download .hex' }).click()
    ]);
    await expect(page.locator('p.status')).toContainText('Downloaded');
  });
});

test.describe('MakeCode-style toolbox (M3 step 4b)', () => {
  test('search finds blocks in any category', async ({ page }) => {
    await openEditor(page);
    await page
      .getByRole('group', { name: 'Blocks to add' })
      .getByRole('button', { name: 'Search blocks' })
      .click();
    await page.getByPlaceholder('Search blocks…').fill('tone');
    await expect(
      page.locator('.blocklyFlyout .blocklyText', { hasText: 'play tone' })
    ).toBeVisible();
    await page.getByPlaceholder('Search blocks…').fill('radio send');
    await expect(
      page.locator('.blocklyFlyout .blocklyText', { hasText: 'radio send number' })
    ).toBeVisible();
  });

  test('Advanced opens Functions, Text, Pins, Serial and Control', async ({ page }) => {
    await openEditor(page);
    // Advanced's categories have their own chips in the drawer bar (CE-6).
    for (const category of ['Functions', 'Text', 'Pins', 'Serial', 'Control']) {
      await page.locator(`[data-chip="${category.toLowerCase()}"]`).click();
      const drawer = page.getByTestId('block-drawer');
      await expect(drawer.getByRole('heading', { name: category, exact: true })).toBeVisible();
      await expect(page.locator('.blocklyToolboxFlyout .blocklyDraggable').first()).toBeVisible();
    }
    await page.locator('[data-chip="text"]').click();
    await page.locator('[data-chip="text"]').click();
    await expect(page.getByTestId('block-drawer')).toBeHidden();
  });

  test('the RGB LEDs extension adds its blocks', async ({ page }) => {
    await openEditor(page);
    await expect(page.locator('[data-chip="neopixel"]')).toHaveCount(0);
    await page.locator('[data-chip="extensions"]').click();
    await page.locator('.blocklyFlyout .blocklyFlyoutButton', { hasText: 'RGB LEDs' }).click();
    await expect(page.locator('[data-chip="neopixel"]')).toBeAttached();
  });
});

// Two micro:bits talking by radio (sim-radio spec SR-a): micro:bit 1 sends 5 on button A;
// micro:bit 2 shows the number it receives.
const radioPair = (receiverGroup: number) =>
  JSON.stringify({
    format: 'robot-for-all-program',
    version: 1,
    name: `Radio pair ${receiverGroup}`,
    program: {
      version: 1,
      handlers: [
        { type: 'on_start', body: [{ type: 'x_radio_group', group: 1 }] },
        {
          type: 'on_button',
          button: 'A',
          body: [{ type: 'x_radio_send_number', value: { type: 'number', value: 5 } }]
        }
      ]
    },
    second: {
      program: {
        version: 1,
        handlers: [
          { type: 'on_start', body: [{ type: 'x_radio_group', group: receiverGroup }] },
          {
            type: 'x_on_radio_number',
            body: [{ type: 'show_number', value: { type: 'x_received_number' } }]
          }
        ]
      }
    }
  });

test.describe('two micro:bits and the radio (sim-radio SR-a)', () => {
  const board = (page: Page, n: 1 | 2) =>
    page.frameLocator(
      n === 1 ? 'iframe[title="On-screen micro:bit"]' : 'iframe[title="On-screen micro:bit 2"]'
    );
  const lit = (page: Page, n: 1 | 2) =>
    board(page, n)
      .locator('#LEDsOn > *')
      .evaluateAll(
        (leds) => leds.filter((led) => (led as SVGElement).style.display === 'inline').length
      );
  const openPair = async (page: Page, group: number) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    await page.getByLabel('Open a file').setInputFiles({
      name: 'radio.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(radioPair(group))
    });
    await expect(
      (await openMore(page)).getByRole('button', { name: 'micro:bit 2', exact: true })
    ).toBeVisible();
  };

  test('add and remove a second micro:bit; each keeps its own program', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'Add a second micro:bit' }).click();
    const one = page.getByRole('button', { name: 'micro:bit 1', exact: true });
    const two = page.getByRole('button', { name: 'micro:bit 2', exact: true });
    await expect(one).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('iframe[title="On-screen micro:bit 2"]')).toHaveCount(1);
    await two.click();
    await expect(two).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: "Which micro:bit's program?" })).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await (await openMore(page)).getByRole('button', { name: 'Remove micro:bit 2' }).click();
    await expect(page.locator('iframe[title="On-screen micro:bit 2"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a second micro:bit' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('button A on micro:bit 1 sends a number that micro:bit 2 shows', async ({ page }) => {
    test.setTimeout(45_000);
    await openPair(page, 1);
    await runProgram(page);
    await expect.poll(() => lit(page, 2), { timeout: 15_000 }).toBe(0);
    // micro:bit 1's program may still be starting when micro:bit 2 goes dark, and a press before
    // it runs is lost: press again each second until micro:bit 2 shows the number.
    await expect
      .poll(
        async () => {
          await board(page, 1).locator('#ButtonA').click();
          return lit(page, 2);
        },
        { timeout: 20_000, intervals: [1_000] }
      )
      .toBeGreaterThan(0);
    await expect(page.getByText('📶')).toBeVisible();
  });

  test('the two-micro:bit project comes back after a reload, and Download asks which', async ({
    page
  }) => {
    await openPair(page, 1);
    await page.reload();
    await expect(
      (await openMore(page)).getByRole('button', { name: 'micro:bit 2', exact: true })
    ).toBeVisible();
    await page
      .getByRole('group', { name: "Which micro:bit's program?" })
      .getByLabel('micro:bit 2')
      .check();
    const hex = page.waitForEvent('download');
    await (await openMore(page)).getByRole('button', { name: 'Download .hex' }).click();
    expect((await hex).suggestedFilename()).toBe('Radio-pair-1-microbit-2.hex');
  });

  test('the rhino collar lesson opens both micro:bits, and the reading arrives (SR-c)', async ({
    page
  }) => {
    await page.goto('/lessons/p2-radio-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.getByLabel('Program name')).toHaveValue('Rhino collar and ranger');
    await expect(
      (await openMore(page)).getByRole('button', { name: 'micro:bit 2', exact: true })
    ).toBeVisible();
    await runProgram(page);
    // The collar sends the temperature every 2 seconds; the ranger's micro:bit shows it.
    await expect.poll(() => lit(page, 2), { timeout: 20_000 }).toBeGreaterThan(0);
  });

  test('the code keeper accepts a one-time code once, then refuses it (CY-c1)', async ({
    page
  }) => {
    // Two simulated micro:bits and a six-digit number scrolled across the phone: slow on CI.
    test.slow();
    await page.goto('/lessons/p2-codekeeper-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.getByLabel('Program name')).toHaveValue('Code keeper');
    await runProgram(page);
    // The app makes a code and sends it; the phone shows it. On a slow machine the first press
    // can come before the program runs, so press again until a code arrives (a new code each time).
    await expect(async () => {
      await board(page, 1).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 2), { timeout: 10_000 }).toBeGreaterThan(0);
    }).toPass({ timeout: 40_000 });
    // Let the phone finish scrolling before its button is pressed. A retried press makes a second
    // code that scrolls straight after the first, and a scrolling number goes dark between its
    // digits, so wait until the phone stays dark for 3 seconds: it then holds the newest code.
    await expect(async () => {
      for (let i = 0; i < 15; i += 1) {
        expect(await lit(page, 2)).toBe(0);
        await page.waitForTimeout(200);
      }
    }).toPass({ timeout: 40_000 });
    // The phone sends it back: ✔ (5 lights) the first time, ✗ (9 lights) the second.
    await board(page, 2).locator('#ButtonA').click();
    await expect.poll(() => lit(page, 1), { timeout: 30_000 }).toBe(5);
    await board(page, 2).locator('#ButtonA').click();
    await expect.poll(() => lit(page, 1), { timeout: 30_000 }).toBe(9);
  });

  test('a message without the team code word is not trusted (CY-c1)', async ({ page }) => {
    await page.goto('/lessons/p2-whosent-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await runProgram(page);
    // The pretender (button B) sends GO without the code word: a confused face (7 lights) on
    // micro:bit 2. Pressed again until both micro:bits are running.
    await expect(async () => {
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 2), { timeout: 3_000 }).toBe(7);
    }).toPass({ timeout: 20_000 });
  });

  test('the red-flag counter shows a cross for two red flags (CY-c2)', async ({ page }) => {
    await page.goto('/lessons/p2-redflag-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page.getByLabel('Program name')).toHaveValue('Red-flag counter');
    await runProgram(page);
    // Question 1 scrolls once the micro:bit runs. Each answer waits for the last number to finish
    // scrolling, as two presses during one scroll count once. Yes, yes, no: two red flags, a cross
    // (9 lights).
    const scrolled = async () => {
      await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBeGreaterThan(0);
      await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBe(0);
    };
    await scrolled();
    for (const button of ['#ButtonA', '#ButtonA']) {
      await board(page, 1).locator(button).click();
      await scrolled();
    }
    await board(page, 1).locator('#ButtonB').click();
    await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBe(9);
  });

  test('only an answer to the challenge, with the code word, passes (CY-c2)', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/lessons/p2-challenge-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await runProgram(page);
    // On a slow machine micro:bit 2 can still be starting, or a press can be lost: each round
    // starts again from an answer without a challenge, which always ends in a cross.
    await expect(async () => {
      // An answer without a challenge first: ✗ (9 lights) on the team's micro:bit, and it stays.
      await board(page, 1).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 2), { timeout: 3_000 }).toBe(9);
      await page.waitForTimeout(2000);
      await expect.poll(() => lit(page, 2), { timeout: 2_000 }).toBe(9);
      // Challenged (a small square, 8 lights; the app scrolls "?"), then the right word: ✔.
      await board(page, 2).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 2), { timeout: 5_000 }).toBe(8);
      await expect.poll(() => lit(page, 1), { timeout: 10_000 }).toBeGreaterThan(0);
      await expect.poll(() => lit(page, 1), { timeout: 10_000 }).toBe(0);
      await board(page, 1).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 2), { timeout: 5_000 }).toBe(5);
    }).toPass({ timeout: 110_000 });
  });

  const openStarter = async (page: Page, lesson: string) => {
    await page.goto(`/lessons/${lesson}/`);
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await runProgram(page);
  };

  test('cancelling a payment request read to the end shows a cross at the bank (CY-c3)', async ({
    page
  }) => {
    await openStarter(page, 'p2-readend-01');
    await expect(async () => {
      await board(page, 2).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 1), { timeout: 3_000 }).toBeGreaterThan(1);
    }).toPass({ timeout: 20_000 });
    // Once the request has scrolled, cancel: the bank shows ✗ (9 lights).
    await expect(async () => {
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 2), { timeout: 3_000 }).toBe(9);
    }).toPass({ timeout: 30_000 });
  });

  test('the bank raises the alarm when the phone goes quiet (CY-c3)', async ({ page }) => {
    await openStarter(page, 'p2-heartbeat-01');
    await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2000);
    await board(page, 1).locator('#ButtonA').click();
    await expect.poll(() => lit(page, 2), { timeout: 15_000 }).toBe(9);
  });

  test('a payment needs the request and a call-back confirmation (CY-c3)', async ({ page }) => {
    await openStarter(page, 'p2-callback-01');
    // Both micro:bits running (the boss's figure, the clerk's small square) before any press,
    // so the request isn't lost; then pay without calling back: ✗.
    await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBe(11);
    await expect.poll(() => lit(page, 2), { timeout: 15_000 }).toBe(8);
    await page.waitForTimeout(1000);
    await board(page, 1).locator('#ButtonA').click();
    await page.waitForTimeout(1500);
    await board(page, 2).locator('#ButtonB').click();
    await expect.poll(() => lit(page, 2), { timeout: 15_000 }).toBe(9);
    // Call back, the boss confirms on the second channel, then pay: ✔ (5 lights).
    await page.waitForTimeout(1000);
    await board(page, 2).locator('#ButtonA').click();
    await page.waitForTimeout(1500);
    await board(page, 1).locator('#ButtonB').click();
    await page.waitForTimeout(2500);
    await board(page, 2).locator('#ButtonB').click();
    await expect.poll(() => lit(page, 2), { timeout: 15_000 }).toBe(5);
  });

  test('the check digit passes a good account number and fails a typo (CY-c3)', async ({
    page
  }) => {
    await openStarter(page, 'p2-lookalike-01');
    await expect(async () => {
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 1), { timeout: 3_000 }).toBe(5);
    }).toPass({ timeout: 30_000 });
    await board(page, 1).locator('#ButtonA').click();
    await expect(async () => {
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 1), { timeout: 3_000 }).toBe(9);
    }).toPass({ timeout: 30_000 });
  });

  test('a price under half the average raises the too-cheap alarm (CY-c3)', async ({ page }) => {
    test.setTimeout(120_000);
    await openStarter(page, 'p2-cheap-01');
    // A press during a scroll can be lost on a slow machine: start again from the first price
    // (R5800), move on to the second (R2500) once it has scrolled, then check it.
    await expect(async () => {
      await page.getByRole('button', { name: 'Restart' }).first().click();
      await expect.poll(() => lit(page, 1), { timeout: 10_000 }).toBeGreaterThan(0);
      await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBe(0);
      await board(page, 1).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 1), { timeout: 5_000 }).toBeGreaterThan(0);
      await expect.poll(() => lit(page, 1), { timeout: 15_000 }).toBe(0);
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 1), { timeout: 4_000 }).toBe(9);
    }).toPass({ timeout: 110_000 });
  });

  test('the family lock box opens for the code A A B (CY-c3)', async ({ page }) => {
    test.setTimeout(90_000);
    await openStarter(page, 'p2-lockbox-01');
    // Two presses between the program's checks count once (was_pressed), so on a slow machine a
    // press can be lost: start again from the big square and enter the code until it opens.
    await expect(async () => {
      await page.getByRole('button', { name: 'Restart' }).first().click();
      await expect.poll(() => lit(page, 1), { timeout: 10_000 }).toBe(16);
      await board(page, 1).locator('#ButtonA').click();
      await expect.poll(() => lit(page, 1), { timeout: 3_000 }).toBe(8);
      await page.waitForTimeout(800);
      await board(page, 1).locator('#ButtonA').click();
      await page.waitForTimeout(800);
      await board(page, 1).locator('#ButtonB').click();
      await expect.poll(() => lit(page, 1), { timeout: 4_000 }).toBe(5);
    }).toPass({ timeout: 60_000 });
  });

  test('two tabs on the same device talk when "Talk to my other tab" is on (SR-9)', async ({
    page,
    context
  }) => {
    // Tab 1: the sender alone (micro:bit 2 removed); tab 2: the receiver alone.
    const sender = JSON.parse(radioPair(1)) as Record<string, unknown>;
    const receiver = {
      ...sender,
      name: 'Receiver',
      program: (sender['second'] as { program: unknown }).program
    };
    delete sender['second'];
    delete receiver['second'];
    const open = async (p: Page, file: unknown, fileName: string) => {
      await openEditor(p);
      await (await openMore(p)).getByRole('button', { name: 'My programs' }).click();
      await p.getByLabel('Open a file').setInputFiles({
        name: fileName,
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(file))
      });
      await (await openMore(p)).getByLabel(/Talk to my other tab/).check();
      await runProgram(p);
    };
    await open(page, sender, 'sender.rfa.json');
    const other = await context.newPage();
    await open(other, receiver, 'receiver.rfa.json');
    await expect.poll(() => lit(other, 1), { timeout: 15_000 }).toBe(0);
    // Like a learner switching tabs: press A in tab 1, then look at tab 2.
    await page.bringToFront();
    await board(page, 1).locator('#ButtonA').click();
    await other.bringToFront();
    await expect.poll(() => lit(other, 1), { timeout: 15_000 }).toBeGreaterThan(0);
    // Switched off: the tabs no longer talk.
    await (await openMore(other)).getByLabel(/Talk to my other tab/).uncheck();
    await other.reload();
    await expect(other.getByLabel(/Talk to my other tab/)).not.toBeChecked();
  });

  test('with different radio groups, nothing arrives', async ({ page }) => {
    await openPair(page, 2);
    await runProgram(page);
    await board(page, 1).locator('#ButtonA').click();
    await page.waitForTimeout(3000);
    expect(await lit(page, 2)).toBe(0);
  });
});

test.describe('on-screen micro:bit (M3 step 4)', () => {
  const simulator = (page: Page) => page.frameLocator('iframe[title="On-screen micro:bit"]');
  const litLeds = (page: Page) =>
    simulator(page)
      .locator('#LEDsOn > *')
      .evaluateAll(
        (leds) => leds.filter((led) => (led as SVGElement).style.display === 'inline').length
      );

  test('runs the blocks and lights the LEDs', async ({ page }) => {
    await openEditor(page);
    await importHeart(page);
    await openWorld(page);
    await simulator(page).locator('.play-button').click();
    await expect.poll(() => litLeds(page), { timeout: 15_000 }).toBeGreaterThan(10);
  });

  test('names the board parts the running program uses (MB-4)', async ({ page }) => {
    await openEditor(page);
    await importHeart(page);
    await runProgram(page);
    const inUse = page.getByRole('group', { name: 'In use' });
    await expect(inUse).toBeVisible({ timeout: 15_000 });
    await inUse.getByRole('button', { name: 'LED grid' }).click();
    await expect(page.getByTestId('sim-in-use-about')).toContainText('25 red lights');
    await expect(inUse.getByRole('button', { name: 'Speaker' })).toHaveCount(0);
  });

  test('shows the motor turning from the robot calls the program makes', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const motorFile = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Motor test',
      program: {
        version: 1,
        handlers: [{ type: 'on_start', body: [{ type: 'motor', action: 'forward' }] }]
      }
    });
    await page.getByLabel('Open a file').setInputFiles({
      name: 'motor.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(motorFile)
    });
    await openWorld(page);
    await simulator(page).locator('.play-button').click();
    await expect(page.locator('.motor')).toHaveText('forward', { timeout: 15_000 });
  });

  test('motor driver extension: two motors with speed', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const drive = (motor: string, dir: string, speed: number) => ({
      type: 'x_drive',
      motor,
      dir,
      speed: { type: 'number', value: speed }
    });
    await page.getByLabel('Open a file').setInputFiles({
      name: 'drive.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'robot-for-all-program',
          version: 1,
          name: 'Two motors',
          program: {
            version: 1,
            handlers: [
              { type: 'on_start', body: [drive('A', 'forward', 75), drive('B', 'backward', 40)] }
            ]
          }
        })
      )
    });
    // The extension's category appears because the program uses its blocks.
    await expect(page.locator('[data-chip="motordriver"]')).toBeAttached();
    await runProgram(page);
    await expect(page.locator('.motor')).toHaveText('forward', { timeout: 15_000 });
    await expect(page.locator('.outputs .speed').first()).toHaveText('75%');
    await expect(page.locator('.motor-b')).toHaveText('backward');
    await expect(page.locator('.outputs .speed').nth(1)).toHaveText('40%');
  });

  test('robot sensors: pressing the left whisker makes the program back up', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openEditor(page);
    await page.getByRole('tab', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'Edit as Python' }).click();
    await page
      .getByLabel('Your MicroPython program')
      .fill(
        [
          'from microbit import *',
          'import rfa_robot',
          'while True:',
          '    if rfa_robot.whisker("left"):',
          '        rfa_robot.motor("left", -60)',
          '    else:',
          '        rfa_robot.motor("left", 60)',
          '    sleep(20)',
          ''
        ].join('\n')
      );
    await runProgram(page);
    await expect(page.locator('.motor')).toHaveText('forward', { timeout: 15_000 });
    await expect(page.locator('.outputs .speed').first()).toHaveText('60%');
    const more = await openMore(page);
    await more.getByText('Robot sensors').click();
    await more.getByLabel('Left whisker pressed').check();
    await expect(page.locator('.motor')).toHaveText('backward');
    await more.getByLabel('Left whisker pressed').uncheck();
    await expect(page.locator('.motor')).toHaveText('forward');
  });

  test('Run switches the sound on for a laptop too (Windows Chrome)', async ({ browser }) => {
    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 }
    });
    const page = await context.newPage();
    await openEditor(page);
    await importHeart(page);
    await runProgram(page);
    const state = () =>
      page
        .frameLocator('iframe[title="On-screen micro:bit"]')
        .locator('body')
        .evaluate(() => (window as unknown as { rfaAudioState?: () => string }).rfaAudioState?.());
    await expect.poll(state, { timeout: 15_000 }).toBe('running');
    await context.close();
  });

  test("music plays on a laptop with Chrome's desktop sound rules", async ({
    playwright,
    baseURL
  }) => {
    // Desktop Chrome only lets a page make sound after a click in that page; Playwright's default
    // is more relaxed, so launch with the real desktop rule.
    const desktop = await playwright.chromium.launch({
      args: ['--autoplay-policy=document-user-activation-required']
    });
    const page = await desktop.newPage({ baseURL, viewport: { width: 1366, height: 768 } });
    // Record the state of the sound engine every time a sound is made, in every frame.
    await page.addInitScript(() => {
      const record = (ctx: BaseAudioContext) => {
        const top = window.top as unknown as { rfaSounds?: string[] };
        (top.rfaSounds ??= []).push(ctx.state);
      };
      const proto = BaseAudioContext.prototype;
      const source = proto.createBufferSource;
      const oscillator = proto.createOscillator;
      proto.createBufferSource = function (this: BaseAudioContext) {
        record(this);
        return source.call(this);
      };
      proto.createOscillator = function (this: BaseAudioContext) {
        record(this);
        return oscillator.call(this);
      };
    });
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    await page.getByLabel('Open a file').setInputFiles({
      name: 'tune.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'robot-for-all-program',
          version: 1,
          name: 'Tune',
          program: { version: 1, handlers: [] },
          python:
            'from microbit import *\nimport music\nwhile True:\n    music.play(["C4:4", "E4:4", "G4:4"])\n'
        })
      )
    });
    await runProgram(page);
    const sounds = () =>
      page.evaluate(() => (window as unknown as { rfaSounds?: string[] }).rfaSounds ?? []);
    await expect
      .poll(async () => (await sounds()).includes('running'), { timeout: 15_000 })
      .toBe(true);
    // Test sound beeps from this page too.
    await (await openMore(page)).getByRole('button', { name: /Test sound/ }).click();
    await expect(page.locator('.sound-off')).toHaveCount(0);
    await desktop.close();
  });

  test('Run switches the sound on (browsers only allow it after a tap)', async ({ page }) => {
    await openEditor(page);
    await importHeart(page);
    await runProgram(page);
    const state = () =>
      page
        .frameLocator('iframe[title="On-screen micro:bit"]')
        .locator('body')
        .evaluate(() => (window as unknown as { rfaAudioState?: () => string }).rfaAudioState?.());
    await expect.poll(state, { timeout: 15_000 }).toBe('running');
  });

  test('the search box is never covered by the blocks (phone)', async ({ page }) => {
    await openEditor(page);
    await page.locator('.drawer-bar').getByRole('button', { name: 'Search blocks' }).click();
    const search = page.getByPlaceholder('Search blocks…');
    const onTop = await search.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    });
    expect(onTop).toBe(true);
  });

  test('the Shake button shakes the on-screen micro:bit', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const shakeFile = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Shake test',
      program: {
        version: 1,
        handlers: [
          { type: 'x_on_gesture', gesture: 'shake', body: [{ type: 'show_icon', icon: 'HAPPY' }] }
        ]
      }
    });
    await page.getByLabel('Open a file').setInputFiles({
      name: 'shake.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(shakeFile)
    });
    await runProgram(page);
    await page.waitForTimeout(500);
    expect(await litLeds(page)).toBe(0);
    // On a slow machine the program may still be starting when Shake is first pressed, and a
    // shake it hasn't started listening for is lost. So shake again each second until the face
    // shows (HAPPY lights 7 LEDs): the handler shows the same face however often it runs.
    const more = await openMore(page);
    await expect(async () => {
      await more.getByRole('button', { name: 'shake', exact: true }).click();
      expect(await litLeds(page)).toBe(7);
    }).toPass({ timeout: 20_000, intervals: [1_000] });
  });

  test('Game blocks run on screen (game.py is added for them)', async ({ page }) => {
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const gameFile = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Game test',
      program: {
        version: 1,
        handlers: [
          {
            type: 'on_start',
            body: [
              {
                type: 'set',
                name: 'player',
                value: {
                  type: 'x_sprite_create',
                  x: { type: 'number', value: 1 },
                  y: { type: 'number', value: 1 }
                }
              },
              {
                type: 'set',
                name: 'goal',
                value: {
                  type: 'x_sprite_create',
                  x: { type: 'number', value: 3 },
                  y: { type: 'number', value: 3 }
                }
              }
            ]
          }
        ]
      }
    });
    await page.getByLabel('Open a file').setInputFiles({
      name: 'game.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(gameFile)
    });
    await runProgram(page);
    await expect.poll(() => litLeds(page), { timeout: 15_000 }).toBe(2);
  });

  test('switching back to Blocks runs the blocks, and keeps the Python as a named copy', async ({
    page
  }) => {
    // Confirm the switch, and name the Python copy when asked.
    page.on(
      'dialog',
      (dialog) =>
        void (dialog.type() === 'prompt' ? dialog.accept('Square in Python') : dialog.accept())
    );
    await openEditor(page);
    await (await openMore(page)).getByRole('button', { name: 'My programs' }).click();
    const happyFile = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Faces',
      program: {
        version: 1,
        handlers: [{ type: 'on_start', body: [{ type: 'show_icon', icon: 'HAPPY' }] }]
      }
    });
    await page.getByLabel('Open a file').setInputFiles({
      name: 'faces.rfa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(happyFile)
    });
    await page.getByRole('tab', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'Edit as Python' }).click();
    await page
      .getByLabel('Your MicroPython program')
      .fill('from microbit import *\ndisplay.show(Image.SQUARE)\n');
    await runProgram(page);
    await expect(page.getByText('Running: your typed Python')).toBeVisible();
    await expect.poll(() => litLeds(page), { timeout: 15_000 }).toBe(16);
    // The Blocks tab switches back to the blocks: the happy face (7 LEDs) runs again.
    await page.getByRole('tab', { name: 'Blocks' }).click();
    await expect(page.getByText('Running: your blocks')).toBeVisible();
    await expect.poll(() => litLeds(page), { timeout: 15_000 }).toBe(7);
    // The running simulator keeps the page busy; a direct click event avoids scroll races.
    await (
      await openMore(page)
    )
      .getByRole('button', { name: 'My programs' })
      .dispatchEvent('click');
    await expect(page.getByRole('dialog').getByText('Square in Python')).toBeVisible();
  });

  test('runs Python the learner types', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openEditor(page);
    await page.getByRole('tab', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'Edit as Python' }).click();
    await page
      .getByLabel('Your MicroPython program')
      .fill(
        'from microbit import *\nimport rfa_robot\nrfa_robot.motor("left", -100)\ndisplay.show(Image.SQUARE)\n'
      );
    await runProgram(page);
    await expect(page.locator('.motor')).toHaveText('backward', { timeout: 15_000 });
    await expect.poll(() => litLeds(page), { timeout: 15_000 }).toBe(16);
    // Typed Python is kept after a reload.
    await page.reload();
    await page.getByRole('tab', { name: 'Python' }).click();
    await expect(page.getByLabel('Your MicroPython program')).toHaveValue(/Image\.SQUARE/);
  });
});

test.describe('drive it with code (machines TI-16)', () => {
  test('a lesson link shows the Try it machine the motor turns', async ({ page }) => {
    const file = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Turn the gears',
      program: {
        version: 1,
        handlers: [{ type: 'on_start', body: [{ type: 'motor', action: 'forward' }] }]
      }
    });
    const open = Buffer.from(file).toString('base64url');
    await page.goto(`/code/#open=${open}&machine=gear-train`);
    const machine = page.getByRole('region', { name: 'Machine your motor turns' });
    await expect(machine).toBeVisible();
    await expect(machine.getByText('Stopped')).toBeVisible();
    await openWorld(page);
    await page.frameLocator('iframe[title="On-screen micro:bit"]').locator('.play-button').click();
    await expect(machine.getByText(/Turning forwards at 60 turns a minute/)).toBeVisible({
      timeout: 15_000
    });
  });

  test('the gears lesson opens its program with the gear train (TI-c2e2)', async ({ page }) => {
    await page.goto('/lessons/p2-gears-01/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page).toHaveURL(/&machine=gear-train$/);
    await expect(page.getByRole('region', { name: 'Machine your motor turns' })).toBeVisible();
  });
});

test.describe('simulator and block voices (VO-S)', () => {
  test.beforeEach(async ({ page }) => {
    // The phone's voice, recorded instead of spoken.
    await page.addInitScript(() => {
      const said: string[] = [];
      (window as unknown as { said: string[] }).said = said;
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          speaking: false,
          pending: false,
          speak: (u: SpeechSynthesisUtterance) => said.push(u.text),
          cancel: () => undefined,
          getVoices: () => []
        }
      });
    });
  });
  const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

  test('the say block is heard from the on-screen robot and shown under its outputs', async ({
    page
  }) => {
    const file = JSON.stringify({
      format: 'robot-for-all-program',
      version: 1,
      name: 'Robot talks',
      program: {
        version: 1,
        handlers: [{ type: 'on_start', body: [{ type: 'x_say', phrase: 'too_close' }] }]
      }
    });
    await page.goto(`/code/#open=${Buffer.from(file).toString('base64url')}`);
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await runProgram(page);
    await expect(page.locator('.simulator .says')).toHaveText('🔊 Too close!', {
      timeout: 15_000
    });
    expect(await said(page)).toContain('Too close!');
    // Say blocks: a tapped block says its words.
    await (
      await openMore(page)
    )
      .getByLabel("Say blocks out loud when I tap them (phone's voice)")
      .check();
    await page.keyboard.press('Escape');
    // Back to the whole workspace: the robot world panel closes with its ✕.
    await page.getByTestId('sheet-robot').getByRole('button', { name: 'Close' }).click();
    // Tap the block's "say" label, not its middle, which is the phrase's dropdown.
    await page
      .locator('.blocklyWorkspace .blocklyDraggable')
      .last()
      .click({ position: { x: 12, y: 12 } });
    await expect.poll(async () => (await said(page)).at(-1)).toMatch(/say Too close!/);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(360);
  });
});

// The code editor as a full-screen tool (code editor redesign CE-R1).
test.describe('the editor as a tool (CE-R1)', () => {
  test('the simulator loads on the first Run, not with the page', async ({ page }) => {
    const simulator: string[] = [];
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith('/simulator/') || /\/Simulator\.[\w-]+\.js$/.test(path))
        simulator.push(path);
    });
    await openEditor(page);
    await expect(page.locator('[data-testid="code-editor"][data-ready]')).toBeAttached();
    await page.waitForTimeout(1000);
    expect(simulator).toEqual([]);
    await expect(page.locator('.sim-area')).toHaveCount(0);
    // Run is on screen without scrolling, gold, bottom right; no site menu around the tool.
    await expect(page.getByTestId('run')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('footer')).toHaveCount(0);
    await page.getByTestId('run').click();
    await expect(page.getByTestId('sheet-robot').getByRole('dialog')).toBeVisible();
    await expect(page.locator('.sim-area iframe')).toBeAttached({ timeout: 15_000 });
    expect(simulator.length).toBeGreaterThan(0);
    // ⌄ Blocks goes back to the whole workspace.
    await page.getByTestId('sheet-robot').getByRole('button', { name: 'Blocks' }).click();
    await expect(page.getByTestId('sheet-robot').getByRole('dialog')).toBeHidden();
  });

  test('every control of the old page is in More', async ({ page }) => {
    await openEditor(page);
    const more = await openMore(page);
    for (const name of [
      'My programs',
      'Download .hex',
      'Send to micro:bit',
      'Open the robot world',
      /Test sound/,
      'Sensors and motors',
      'Add a second micro:bit',
      'Build together',
      'Help'
    ])
      await expect(
        more.getByRole('button', { name, exact: typeof name === 'string' })
      ).toBeAttached();
    await expect(more.getByLabel('Program name')).toBeAttached();
    await expect(more.getByLabel(/Talk to my other tab/)).toBeAttached();
    await expect(more.getByRole('link', { name: 'Junior' })).toBeAttached();
    await expect(more.getByText(/Snap blocks together to make a program/)).toBeAttached();
    // The sheet closes with Esc, and the ✕ and a tap on the dimmed page close it too.
    await page.keyboard.press('Escape');
    await expect(more).toBeHidden();
    await openMore(page);
    await more.getByRole('button', { name: 'Close' }).click();
    await expect(more).toBeHidden();
    await openMore(page);
    await page.mouse.click(180, 60);
    await expect(more).toBeHidden();
  });

  test('Undo and Redo take back a block and bring it again', async ({ page }) => {
    await openEditor(page);
    // Count the starting program's blocks only once the editor has opened it.
    await expect(page.locator('[data-testid="code-editor"][data-ready]')).toBeAttached();
    const blocks = page.locator(
      '.blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas > .blocklyDraggable'
    );
    const before = await blocks.count();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await page.locator('[data-chip="basic"]').click();
    const block = page.locator('.blocklyFlyout .blocklyDraggable').first();
    const box = await block.boundingBox();
    if (!box) throw new Error('no block in the drawer');
    await page.mouse.move(box.x + 12, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y - 120, { steps: 8 });
    await page.mouse.move(box.x + 60, 260, { steps: 8 });
    await page.mouse.up();
    await expect(blocks).toHaveCount(before + 1);
    await expect(page.getByTestId('block-drawer')).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(blocks).toHaveCount(before);
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(blocks).toHaveCount(before + 1);
  });
});
