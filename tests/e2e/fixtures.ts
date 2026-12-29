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
 * The code editor's More sheet (code editor redesign CE-9): My programs, Download, the second
 * micro:bit, the toggles and the board notes live there. Opens it if it's closed (closing the
 * robot world first) and returns it.
 */
export async function openMore(page: import('@playwright/test').Page) {
  const sheet = page.locator('dialog.more-sheet');
  if (await sheet.evaluate((d: HTMLDialogElement) => d.open)) return sheet;
  await page.evaluate(() =>
    document.querySelector<HTMLDialogElement>('dialog.robot-sheet')?.close()
  );
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(sheet).toBeVisible();
  return sheet;
}

/** A button that is in the code editor's More sheet: opens the sheet first on the editor's page. */
export async function inMore(page: import('@playwright/test').Page, name: string | RegExp) {
  const button = page.getByRole('button', { name });
  await page.locator('dialog.more-sheet').or(button).first().waitFor({ state: 'attached' });
  if (await page.locator('dialog.more-sheet').count()) await openMore(page);
  return page.getByRole('button', { name });
}

/**
 * The code editor's robot world (CE-8): the simulator loads and slides up the first time it opens.
 * Opens it from More without running, if it's closed.
 */
export async function openRobotWorld(page: import('@playwright/test').Page) {
  const sheet = page.locator('dialog.robot-sheet');
  if (await sheet.evaluate((d: HTMLDialogElement) => d.open)) return sheet;
  await openMore(page);
  await page.getByRole('button', { name: 'Robot world', exact: true }).click();
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The on-screen simulator in the code editor: opens the robot world first (CE-8, CE-13). */
export async function sim(page: import('@playwright/test').Page) {
  await page.locator('dialog.robot-sheet, .simulator').first().waitFor({ state: 'attached' });
  if (await page.locator('dialog.robot-sheet').count()) await openRobotWorld(page);
  return page.locator('.simulator');
}

/** Something in the code editor's robot world (the Nugget panel, the lesson's checks). */
export async function inWorld(page: import('@playwright/test').Page, testId: string) {
  await page
    .locator(`dialog.robot-sheet, [data-testid="${testId}"]`)
    .first()
    .waitFor({ state: 'attached' });
  if (await page.locator('dialog.robot-sheet').count()) await openRobotWorld(page);
  return page.getByTestId(testId);
}
