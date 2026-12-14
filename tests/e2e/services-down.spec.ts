// Offline-first is the first defence (resilience and security RS-7, acceptance criterion 3): with
// any one of our services down, a lesson, the code editor with the on-screen micro:bit, and
// recording an answer sheet still work. Each service answers 503 in turn.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SERVICES = [
  'db',
  'signin',
  'cert',
  'helper',
  'notify',
  'rooms',
  'files',
  'compete',
  'shop',
  'lesson-store'
] as const;

const LEARNER = '11111111-1111-4111-8111-111111111111';
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const simulator = (page: Page) => page.frameLocator('iframe[title="On-screen micro:bit"]');

async function signInLearner(page: Page) {
  await page.goto('/class/');
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({
          learnerId: id,
          nickname: 'Thandi R',
          avatar: 'rocket',
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
}

test.describe('one service down (RS-7)', () => {
  for (const down of SERVICES) {
    test(`with /${down}/ down, lessons, the editor and recording still work`, async ({ page }) => {
      // The other services answer as usual (faked); the one that is down answers 503.
      await page.route('**/db/rest/v1/sheet_records*', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 201, body: '' })
          : route.fulfill(json([]))
      );
      await page.route('**/db/rest/v1/badge_awards*', (route) => route.fulfill(json([])));
      await page.route('**/cert/badges', (route) => route.fulfill(json({ awarded: [] })));
      await page.route(`**/${down}/**`, (route) =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"error":"down"}'
        })
      );

      // A lesson.
      await page.goto('/lessons/p1-crank-01/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Crank-powered waving rhino'
      );
      await expect(page.getByRole('heading', { level: 2, name: 'Make' })).toBeVisible();

      // The code editor, and a program running on the on-screen micro:bit.
      await page.goto('/lessons/p2-robot-01/');
      await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
      await expect(page.locator('.blocklySvg').first()).toBeVisible();
      await page.locator('.simulator').getByRole('button', { name: 'Run' }).click();
      await expect(simulator(page).locator('#ButtonA')).toBeAttached({ timeout: 15_000 });

      // Recording an answer sheet: sent, or kept on the phone while the database is down.
      await signInLearner(page);
      await page.goto('/me/');
      await expect(page.getByRole('heading', { name: /Hello, Thandi R/ })).toBeVisible();
      await page.getByLabel(/Sheet code/).fill('p1-crank-01-81feed');
      await page.getByRole('button', { name: 'Find the sheet' }).click();
      await expect(page.getByText('Tick what your paper sheet shows.')).toBeVisible();
      await page.locator('fieldset input[type="checkbox"]').first().check();
      const yes = page.getByRole('radio', { name: 'Yes' });
      for (let i = 0; i < (await yes.count()); i++) await yes.nth(i).check();
      await page.getByRole('button', { name: 'Save' }).click();
      if (down === 'db') {
        await expect(page.getByRole('status')).toContainText('Saved on this phone');
        await expect(page.getByText('⏳ saved on this phone')).toBeVisible();
      } else {
        await expect(page.getByRole('status')).toContainText('Saved and sent.');
      }
    });
  }
});
