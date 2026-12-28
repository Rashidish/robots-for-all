// AI Lab movement trainer (AI-7): the phone's own motion sensor, faked here with motion events.
import { expect, test, type Page } from '@playwright/test';
import { openMore } from './fixtures';

/** Sends motion events like a phone does (about 60 a second): lying still, or shaking. */
async function fakeSensor(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __move: string };
    w.__move = 'still';
    setInterval(() => {
      // A wave: side to side about eight times a second.
      const shake = w.__move === 'shake';
      const x = shake ? 15 * Math.sin((performance.now() / 125) * 2 * Math.PI) : 0;
      window.dispatchEvent(
        new DeviceMotionEvent('devicemotion', {
          accelerationIncludingGravity: { x, y: 0, z: 9.81 },
          interval: 16
        })
      );
    }, 16);
  });
}
/**
 * Newer Chromium has the iPhone's DeviceMotionEvent.requestPermission and refuses it in a test
 * browser; a phone where the learner taps Allow says "granted", as here.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const motion = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof motion.requestPermission === 'function')
      motion.requestPermission = () => Promise.resolve('granted');
  });
});

const move = (page: Page, kind: 'still' | 'shake') =>
  page.evaluate((k) => ((window as unknown as { __move: string }).__move = k), kind);

test('a learner teaches the AI two moves with the phone and uses it in code', async ({ page }) => {
  // Ten recordings, each with a countdown, take about half a minute.
  test.setTimeout(120_000);
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Teach it moves' }).click();
  await expect(page.getByRole('heading', { name: 'Teach it moves', level: 1 })).toBeVisible();
  page.on('request', (r) => {
    // The anonymous model count (AI-26) is the only thing allowed out; ai-words checks it.
    if (r.method() !== 'GET' && !r.url().endsWith('/rpc/count_ai_models')) sent.push(r.url());
  });
  await fakeSensor(page);

  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('wave');
  await trainer.getByRole('button', { name: 'Next' }).click();
  await trainer.getByRole('button', { name: 'Start the motion sensor' }).click();
  await expect(trainer.getByRole('meter')).toBeVisible();

  for (let k = 0; k < 5; k++) {
    for (const [group, kind] of [
      ['wave', 'shake'],
      ['still', 'still']
    ] as const) {
      await trainer.getByRole('radio', { name: new RegExp(group) }).check();
      await move(page, kind);
      await trainer.getByRole('button', { name: 'Record a move' }).click();
      await expect(trainer.getByText('Got it')).toBeVisible();
      await trainer.getByRole('button', { name: `Add to ${group}` }).click();
    }
  }
  await trainer.getByRole('button', { name: 'Train', exact: true }).click();
  await expect(trainer.getByRole('heading', { name: '3. Test it' })).toBeVisible();

  await trainer.getByRole('button', { name: 'Watch live' }).click();
  await move(page, 'shake');
  await expect(page.getByTestId('ai-guess')).toContainText('wave');
  await move(page, 'still');
  await expect(page.getByTestId('ai-guess')).toContainText('still');
  expect(sent).toEqual([]);
  // A movement AI runs on the micro:bit itself: no phone link.
  await expect(page.getByTestId('ai-guess-link')).toHaveCount(0);

  // A movement AI runs on the micro:bit too: no note that it needs the phone.
  await trainer.getByRole('button', { name: 'Use it in code' }).click();
  await expect(page).toHaveURL(/\/code\/$/);
  await expect(page.locator('.drawer-bar .chip .rfaLabel', { hasText: /^AI$/ })).toBeVisible();
  await expect((await openMore(page)).getByTestId('ai-phone-only')).toHaveCount(0);
});

test('without a motion sensor, the trainer says so', async ({ page }) => {
  await page.goto('/ai/move/');
  const trainer = page.getByTestId('ai-trainer');
  await trainer.getByRole('button', { name: 'Next' }).click();
  await trainer.getByRole('button', { name: 'Start the motion sensor' }).click();
  await expect(trainer.getByRole('alert')).toContainText('no motion sensor');
});
