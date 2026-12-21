// AI Lab camera trainer (AI-13, AI-h1) on a 360 px phone: the database decides who may open it
// (mocked here), the page says why not in plain words, and when open the face check loads before
// the camera starts, the *Camera on* light shows until it is stopped, and nothing is sent.
// Chromium's fake camera shows a moving test pattern (no face); no real camera is used in tests.
import { expect, test } from './fixtures';

test.use({
  permissions: ['camera'],
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    ...(process.env['PW_CHROMIUM'] ? { executablePath: process.env['PW_CHROMIUM'] } : {})
  }
});

const answer = (page: import('@playwright/test').Page, why: string | null) =>
  page.route('**/db/rest/v1/rpc/ai_camera_check', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(why) })
  );

test('while the legal switch is off, the trainer stays closed and says so', async ({ page }) => {
  await answer(page, 'switch');
  await page.goto('/ai/');
  // The drafts preview lists it; the live site lists it once it is switched on.
  await page.getByRole('link', { name: 'Teach it things it sees' }).click();
  await expect(page.getByTestId('ai-camera-closed')).toHaveText(
    'The camera trainer is not open yet.'
  );
  await expect(page.getByRole('button', { name: 'Start the camera' })).toHaveCount(0);
  await page.unroute('**/db/rest/v1/rpc/ai_camera_check');
  await answer(page, 'consent');
  await page.reload();
  await expect(page.getByTestId('ai-camera-closed')).toContainText('parent or guardian');
});

test('when open: a picture becomes numbers, the camera light goes when stopped', async ({
  page
}) => {
  await answer(page, null);
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && !r.url().includes('/rpc/ai_camera_check')) sent.push(r.url());
  });
  await page.goto('/ai/camera/');
  await expect(page.getByText('Nothing leaves this phone.')).toBeVisible();
  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('can');
  await trainer.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('ai-camera-on')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByTestId('ai-camera-on')).toHaveText('Camera on', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Take a picture' }).click();
  await expect(page.getByText('Got it. Add it to a group, or take it again.')).toBeVisible({
    timeout: 15_000
  });
  await page.getByRole('button', { name: 'Stop the camera' }).click();
  await expect(page.getByTestId('ai-camera-on')).toHaveCount(0);
  // Nothing was sent anywhere (a trained-model count would be the only thing, and none was made).
  expect(sent.filter((u) => !u.includes('/count'))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('without the face check, no pictures are taken at all', async ({ page }) => {
  await answer(page, null);
  // Offline on first use: the model can't be fetched.
  await page.route('**/models/blazeface-back-1/**', (route) => route.abort('internetdisconnected'));
  await page.goto('/ai/camera/');
  await page.getByTestId('ai-trainer').getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    "The face check couldn't load, so the camera trainer can't take pictures. Try again when you're online."
  );
  await expect(page.getByTestId('ai-camera-on')).toHaveCount(0);
});
