import type { Page } from '@playwright/test';
import { test, expect, openMore } from './fixtures';

// Sending a program to a Pico or ESP32 (ADR-0030 point 4, electronics lab EL-j2c): the editor copies
// main.py over the serial port with MicroPython's raw REPL. The browser's Web Serial is replaced by
// a pretend board that answers like MicroPython and keeps the files it was given.

declare global {
  interface Window {
    boardFiles: Record<string, string>;
    boardRestarted: boolean;
    boardFilters: unknown;
  }
}

async function pretendBoard(page: Page, options: { full?: boolean } = {}) {
  await page.addInitScript((full) => {
    window.boardFiles = {};
    window.boardRestarted = false;
    const enc = new TextEncoder();
    let raw = false;
    let code = '';
    let open: string | null = null;
    let push: ((b: Uint8Array) => void) | null = null;
    const queue: Uint8Array[] = [];
    const say = (text: string) => {
      const b = enc.encode(text);
      if (push) push(b);
      else queue.push(b);
    };
    const run = (src: string): [string, string] => {
      if (src.includes('unique_id')) return ['e6614103e7452d2f\r\n', ''];
      const o = /open\('([^']+)','wb'\)/.exec(src);
      if (o) {
        open = o[1] ?? null;
        if (open) window.boardFiles[open] = '';
        return ['', ''];
      }
      const p = /^w\(a\('([^']*)'\)\)$/.exec(src);
      if (p && open) {
        if (full) return ['', 'Traceback (most recent call last):\r\nOSError: 28\r\n'];
        window.boardFiles[open] += atob(p[1] ?? '');
        return ['', ''];
      }
      if (src === 'f.close()') return ['', ''];
      return ['', 'NameError\r\n'];
    };
    const port = {
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          push = (b) => controller.enqueue(b);
          for (const b of queue.splice(0)) controller.enqueue(b);
        }
      }),
      writable: new WritableStream<Uint8Array>({
        write(bytes) {
          for (const b of bytes) {
            if (!raw) {
              if (b === 1) {
                raw = true;
                code = '';
                say('raw REPL; CTRL-B to exit\r\n>');
              } else if (b === 4) window.boardRestarted = true;
              continue;
            }
            if (b === 2) raw = false;
            else if (b === 4) {
              const [out, err] = run(code);
              code = '';
              say(`OK${out}\x04${err}\x04>`);
            } else code += String.fromCharCode(b);
          }
        }
      }),
      open: async () => undefined,
      close: async () => undefined
    };
    Object.defineProperty(navigator, 'serial', {
      value: {
        requestPort: async (options: unknown) => {
          window.boardFiles = {};
          window.boardFilters = options;
          return port;
        }
      }
    });
  }, options.full ?? false);
}

async function pythonFor(page: Page, board: string) {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Python' }).click();
  await page.getByRole('button', { name: 'Edit as Python' }).click();
  await page.getByLabel('Board').selectOption({ label: board });
}

/**
 * Send to the board through the send sheet (code editor redesign CE-10): the toolbar button opens
 * it; the gold button says it's plugged in, then connects and sends.
 */
async function sendSteps(page: Page, button: string, taps = 2) {
  await page.getByRole('button', { name: button }).click();
  const sheet = page.getByTestId('sheet-send');
  await expect(sheet.getByRole('dialog')).toBeVisible();
  for (let i = 0; i < taps; i++) await sheet.getByTestId('send-go').click();
  return sheet;
}

const program =
  'from machine import Pin\nimport time\nled = Pin(25, Pin.OUT)\nwhile True:\n    led.toggle()\n    time.sleep(0.5)\n';

test.describe('sending to a Pico or ESP32', () => {
  test('a Pico program is copied as main.py and the board restarts', async ({ page }) => {
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    // Pin 25 is the Pico's own LED: not on screen, but fine on the real board.
    await page.getByLabel('Your MicroPython program').fill(program);
    const sheet = await sendSteps(page, 'Send to the Raspberry Pi Pico');
    await expect(page.getByRole('status').filter({ hasText: 'Sent' })).toContainText(
      'Raspberry Pi Pico'
    );
    // Every step ticked off; the gold button now closes the sheet (CE-10).
    for (const step of ['plug', 'connect', 'sending', 'done'])
      await expect(sheet.locator(`li[data-step="${step}"]`)).toHaveAttribute('data-done', 'true');
    await expect(sheet.getByTestId('send-go')).toHaveText('Done');
    await sheet.getByTestId('send-go').click();
    await expect(sheet.getByRole('dialog')).toBeHidden();
    expect(await page.evaluate(() => window.boardFiles)).toEqual({ 'main.py': program });
    expect(await page.evaluate(() => window.boardRestarted)).toBe(true);
    expect(JSON.stringify(await page.evaluate(() => window.boardFilters))).toContain('11914'); // 0x2E8A
  });

  test('Download main.py gives the program as it is typed', async ({ page }) => {
    await pythonFor(page, 'ESP32 development board');
    await page.getByLabel('Your MicroPython program').fill(program);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      (await openMore(page)).getByRole('button', { name: 'Download main.py' }).click()
    ]);
    expect(file.suggestedFilename()).toBe('main.py');
  });

  test('what the board says goes back to the learner', async ({ page }) => {
    await pretendBoard(page, { full: true });
    await pythonFor(page, 'ESP32 development board');
    await page.getByLabel('Your MicroPython program').fill(program);
    const sheet = await sendSteps(page, 'Send to the ESP32 development board');
    await expect(page.getByRole('status').filter({ hasText: 'OSError: 28' })).toBeVisible();
    // In the sheet too, with main.py to download instead (CE-10).
    await expect(sheet.getByTestId('send-error')).toContainText('OSError: 28');
    await expect(sheet.getByTestId('send-download')).toHaveText('Download main.py instead');
    expect(await page.evaluate(() => window.boardRestarted)).toBe(false);
  });

  test('a program for the micro:bit only is stopped before sending', async ({ page }) => {
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    await page
      .getByLabel('Your MicroPython program')
      .fill('from microbit import *\ndisplay.scroll("hi")\n');
    await sendSteps(page, 'Send to the Raspberry Pi Pico', 1);
    await expect(
      page.getByRole('status').filter({ hasText: 'only the micro:bit has' })
    ).toBeVisible();
    expect(await page.evaluate(() => window.boardFiles)).toEqual({});
  });

  test('a level program goes as it is, with the robot calls and sleep for the board (NG-g2b4b)', async ({
    page
  }) => {
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    const level =
      'from microbit import *\nimport rfa_robot\n\nrfa_robot.motor("left", 100)\nsleep(1500)\nrfa_robot.stop()\n';
    await page.getByLabel('Your MicroPython program').fill(level);
    await sendSteps(page, 'Send to the Raspberry Pi Pico');
    await expect(page.getByRole('status').filter({ hasText: 'Sent' })).toBeVisible();
    const files = await page.evaluate(() => window.boardFiles);
    expect(Object.keys(files).sort()).toEqual(['main.py', 'microbit.py', 'rfa_robot.py']);
    expect(files['main.py']).toBe(level);
    expect(files['rfa_robot.py']).toContain('Board: l9110s-pico');
    expect(files['rfa_robot.py']).toContain('from machine import Pin, PWM');
    expect(files['microbit.py']).toContain('def sleep(ms):');
  });
});

test.describe("the connected board's label (EL-j2c2)", () => {
  test("a school's admin sees which board it is; the ID goes only to the register", async ({
    page
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      );
    });
    const calls: { fn: string; body: unknown }[] = [];
    await page.route('**/db/rest/v1/rpc/**', async (route) => {
      const fn = new URL(route.request().url()).pathname.split('/').pop() ?? '';
      calls.push({ fn, body: route.request().postDataJSON() });
      const replies: Record<string, unknown> = {
        board_register_open: true,
        board_seen: true,
        board_label: 'B-3FA9C2'
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(replies[fn] ?? null)
      });
    });
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    await page.getByLabel('Your MicroPython program').fill(program);
    await sendSteps(page, 'Send to the Raspberry Pi Pico');
    await expect(page.getByTestId('board-label')).toHaveText(
      "This board's code is B-3FA9C2. Write it on a sticker: you need it if the board is ever lost."
    );
    const sent = calls.filter((c) => c.fn === 'board_seen' || c.fn === 'board_label');
    expect(sent.map((c) => c.body)).toEqual([
      { p_model: 'pico', p_id: 'E6614103E7452D2F' },
      { p_model: 'pico', p_id: 'E6614103E7452D2F' }
    ]);
  });

  test('nothing is shown signed out', async ({ page }) => {
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    await page.getByLabel('Your MicroPython program').fill(program);
    await sendSteps(page, 'Send to the Raspberry Pi Pico');
    await expect(page.getByRole('status').filter({ hasText: 'Sent' })).toBeVisible();
    await expect(page.getByTestId('board-label')).toHaveCount(0);
  });
});

test.describe('MicroPython on the board once (EL-j2d)', () => {
  test('the Pico: the drive steps and our .uf2; none for the micro:bit', async ({ page }) => {
    await pretendBoard(page);
    await pythonFor(page, 'Raspberry Pi Pico');
    const setup = (await openMore(page)).getByTestId('board-setup');
    await setup.getByText('First time? Put MicroPython on the Raspberry Pi Pico').click();
    await expect(page.getByTestId('board-setup-steps')).toContainText('RPI-RP2');
    await expect(page.getByTestId('board-setup-steps')).toContainText(
      'use Send to the Raspberry Pi Pico'
    );
    await expect(setup).not.toContainText('{n}');
    const link = setup.getByRole('link', { name: 'Download MicroPython 1.29.0' });
    await expect(link).toHaveAttribute('href', '/firmware/pico-micropython-1.29.0.uf2');
    const file = await page.request.get('/firmware/pico-micropython-1.29.0.uf2');
    expect(file.ok()).toBe(true);
    await page.getByLabel('Board').selectOption({ label: 'BBC micro:bit V2' });
    await expect(setup).toHaveCount(0);
  });

  test('the ESP32: from a computer, or from this phone with esptool-js loaded only on the tap', async ({
    page
  }) => {
    const fetched: string[] = [];
    page.on('request', (r) => fetched.push(new URL(r.url()).pathname));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serial', {
        value: {
          requestPort: async () => {
            throw new DOMException('No port chosen', 'NotFoundError');
          }
        }
      });
    });
    await pythonFor(page, 'ESP32 development board');
    const setup = (await openMore(page)).getByTestId('board-setup');
    await setup.getByText('First time? Put MicroPython on the ESP32 development board').click();
    await expect(page.getByTestId('board-setup-steps')).toContainText(
      'esptool.py --chip esp32 write_flash -z 0x1000 esp32-micropython-1.29.0.bin'
    );
    await expect(setup.getByRole('link', { name: 'Download MicroPython 1.29.0' })).toHaveAttribute(
      'href',
      '/firmware/esp32-micropython-1.29.0.bin'
    );
    await setup.getByLabel('From this phone or tablet').check();
    expect(fetched.some((f) => /\/_astro\/esptool\./.test(f))).toBe(false);
    expect(fetched).not.toContain('/firmware/esp32-micropython-1.29.0.bin');
    await setup.getByRole('button', { name: 'Set up the ESP32 development board' }).click();
    // The file is checked and esptool-js loads; closing the port chooser is not an error.
    await expect.poll(() => fetched.some((f) => /\/_astro\/esptool\./.test(f))).toBe(true);
    expect(fetched).toContain('/firmware/esp32-micropython-1.29.0.bin');
    await expect(
      setup.getByRole('button', { name: 'Set up the ESP32 development board' })
    ).toBeEnabled();
    await expect(setup.getByRole('status')).toHaveText('');
  });
});
