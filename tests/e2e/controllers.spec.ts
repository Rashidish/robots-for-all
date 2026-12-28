import type { Page } from '@playwright/test';
import { test, expect, sim } from './fixtures';

// Controller profiles on screen (ADR-0030, electronics lab EL-j2b1): a typed Pico or ESP32 program
// runs on the on-screen micro:bit through the machine shim, and what the screen can't stand in for
// is stopped before it runs, in plain words.

async function pythonFor(page: Page, board: string) {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Python' }).click();
  await page.getByRole('button', { name: 'Edit as Python' }).click();
  await page.getByLabel('Board').selectOption({ label: board });
}

const run = async (page: Page) => (await sim(page)).getByRole('button', { name: 'Run' }).click();

test.describe('a Pico or ESP32 program on screen', () => {
  test('the Pico pin the program sets lights on the on-screen pin', async ({ page }) => {
    await pythonFor(page, 'Raspberry Pi Pico');
    await expect(page.getByTestId('board-note')).toContainText('GP0, GP1, GP2');
    await page
      .getByLabel('Your MicroPython program')
      .fill(
        'from machine import Pin\nimport time\nled = Pin(2, Pin.OUT)\nwhile True:\n    led.on()\n    time.sleep(1)\n'
      );
    await run(page);
    await expect(page.locator('.pins .pin.on')).toHaveText('P2 1', { timeout: 15_000 });
  });

  test('Wi-Fi and pins the screen has not got are stopped before running', async ({ page }) => {
    await pythonFor(page, 'ESP32 development board');
    const code = page.getByLabel('Your MicroPython program');
    await code.fill('import network\nwlan = network.WLAN(network.STA_IF)\n');
    await run(page);
    await expect(page.getByRole('alert')).toContainText('This program uses Wi-Fi (network).');
    await code.fill('from machine import Pin\nled = Pin(2, Pin.OUT)\nled.on()\n');
    await run(page);
    await expect(page.getByRole('alert')).toContainText("Pin 2 isn't on the screen.");
  });
});
