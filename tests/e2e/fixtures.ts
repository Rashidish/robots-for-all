// Shared test setup: every test fails if the page logs an error (including CSP violations)
// or tries to load anything from another site.
import { test as base, expect } from '@playwright/test';

export const test = base.extend<{
  problems: string[];
  boardCareDone: boolean;
  careFlag: undefined;
  simTourSeen: boolean;
  simTourFlag: undefined;
}>({
  // Board care first (board-care BC-3): coding, lab and hardware lessons open only after Board care.
  // Tests start with it done on the device; the gate's own tests set boardCareDone to false.
  boardCareDone: [true, { option: true }],
  careFlag: [
    async ({ page, boardCareDone }, use) => {
      if (boardCareDone) {
        await page.addInitScript(() => {
          try {
            localStorage.setItem('rfa-board-care-done', '1');
          } catch {
            // Storage blocked in this test: the gate shows.
          }
        });
      }
      await use(undefined);
    },
    { auto: true }
  ],
  // The on-screen micro:bit's first-time tour (guides GD-d1b) would cover the editor in every
  // test on /code/, so tests start with it seen; the tour's own test sets simTourSeen to false.
  simTourSeen: [true, { option: true }],
  simTourFlag: [
    async ({ page, simTourSeen }, use) => {
      if (simTourSeen) {
        await page.addInitScript(() => {
          try {
            localStorage.setItem('rfa-guide-tour:sim', '1');
          } catch {
            // Storage blocked in this test: the tour shows.
          }
        });
      }
      await use(undefined);
    },
    { auto: true }
  ],
  problems: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL ?? 'http://localhost:4321').origin;
      // Expected noise: the 404 test's own status, and failed requests while deliberately offline.
      const expected = /status of 404|ERR_INTERNET_DISCONNECTED/;
      // Our services answering with a refusal or being down (403, 503…) is part of those journeys; the
      // page shows its own message, which the tests check (and services-down.spec.ts, RS-7).
      const accountRefusal = (msg: import('@playwright/test').ConsoleMessage) =>
        /^Failed to load resource/.test(msg.text()) &&
        /\/(db|cert|signin|helper|notify|rooms|files|compete|shop|lesson-store|live\/api)\//.test(
          new URL(msg.location().url || 'about:blank', origin).pathname
        );
      page.on('console', (msg) => {
        if (msg.type() === 'error' && !expected.test(msg.text()) && !accountRefusal(msg)) {
          problems.push(`console: ${msg.text()}`);
        }
      });
      page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
      page.on('request', (req) => {
        const url = new URL(req.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin) {
          problems.push(`third-party request: ${req.url()}`);
        }
      });
      await use(problems);
      expect(problems, 'errors or third-party requests').toEqual([]);
    },
    { auto: true }
  ]
});

export { expect };

export const LESSON = '/lessons/p1-crank-01/';
export const SLIDES = '/lessons/p1-crank-01/slides/';
export const TEMPLATE = '/templates/p1-crank-01/rhino-parts/';
export const TEMPLATE_SVG = '/templates/p1-crank-01/rhino-parts.svg';

/** Waits until the service worker is installed and controlling the page. */
export async function waitForServiceWorker(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
  }
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
}

/**
 * The code editor is a full-screen tool (code editor redesign CE-R1): most of its controls are in
 * the More sheet. Opens it (if it isn't open already) and returns it.
 */
export async function openMore(page: import('@playwright/test').Page) {
  await expect(page.locator('[data-testid="code-editor"][data-ready]')).toBeAttached({
    timeout: 15_000
  });
  const sheet = page.getByRole('dialog', { name: 'More', exact: true });
  const button = page.getByTestId('toolbar-more');
  // The button says whether More is open: the sheet can still be sliding away.
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Runs the program with the editor's gold Run (CE-5): the robot world panel opens with it. */
export async function runProgram(page: import('@playwright/test').Page) {
  // Wait until the editor has opened what its link asked for (it may open the robot world).
  await expect(page.locator('[data-testid="code-editor"][data-ready]')).toBeAttached({
    timeout: 15_000
  });
  // More (a modal sheet) closes first; the robot world panel isn't modal and stays.
  if ((await page.getByTestId('toolbar-more').getAttribute('aria-expanded')) === 'true')
    await page.keyboard.press('Escape');
  const panel = page.getByTestId('sheet-robot');
  if (await panel.locator('.sheet').isVisible()) await page.getByTestId('run-again').click();
  else await page.getByTestId('run').click();
  await expect(page.locator('.sim-area iframe').first()).toBeVisible({ timeout: 15_000 });
}

/** Opens the robot world panel without running (More › Open the robot world, CE-8). */
export async function openWorld(page: import('@playwright/test').Page) {
  if (await page.getByTestId('sheet-robot').locator('.sheet').isVisible()) return;
  const more = await openMore(page);
  await more.getByRole('button', { name: 'Open the robot world' }).click();
  await expect(page.locator('.sim-area iframe').first()).toBeVisible({ timeout: 15_000 });
}

/** Closes whichever editor sheet is open (Esc, CE-13). */
export async function closeSheet(page: import('@playwright/test').Page) {
  await page.keyboard.press('Escape');
}
