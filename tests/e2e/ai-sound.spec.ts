// AI Lab sound trainer (AI-12, AI-g1) on a 360 px phone: the database decides who may open it
// (mocked here), the page says why not in plain words, and when open the microphone shows a red
// *Microphone on* light until it is stopped. Nothing is uploaded and no audio is kept.
import { expect, test } from './fixtures';

// Chromium's fake microphone plays a tone; no real sound is ever used in tests.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    ...(process.env['PW_CHROMIUM'] ? { executablePath: process.env['PW_CHROMIUM'] } : {})
  }
});

const answer = (page: import('@playwright/test').Page, why: string | null) =>
  page.route('**/db/rest/v1/rpc/ai_sound_check', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(why) })
  );

test('while the legal switch is off, the trainer stays closed and says so', async ({ page }) => {
  await answer(page, 'switch');
  await page.goto('/ai/');
  // The drafts preview lists it; the live site lists it once it is switched on.
  await page.getByRole('link', { name: 'Teach it sounds' }).click();
  await expect(page.getByTestId('ai-sound-closed')).toHaveText(
    'The sound trainer is not open yet.'
  );
  await expect(page.getByRole('button', { name: 'Start the microphone' })).toHaveCount(0);
});

test('a child explains what is missing: the teacher, then a parent', async ({ page }) => {
  await answer(page, 'teacher');
  await page.goto('/ai/sound/');
  await expect(page.getByTestId('ai-sound-closed')).toContainText('Your teacher');
  await page.unroute('**/db/rest/v1/rpc/ai_sound_check');
  await answer(page, 'consent');
  await page.reload();
  await expect(page.getByTestId('ai-sound-closed')).toContainText('parent or guardian');
  await page.unroute('**/db/rest/v1/rpc/ai_sound_check');
  await answer(page, 'sign_in');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in with your class' })).toBeVisible();
});

test('when open: the microphone light shows while listening and goes when stopped', async ({
  page
}) => {
  await answer(page, null);
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && !r.url().includes('/rpc/ai_sound_check')) sent.push(r.url());
  });
  await page.goto('/ai/sound/');
  await expect(page.getByText('Nothing leaves this phone.')).toBeVisible();
  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('clap');
  await trainer.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('ai-sound-mic')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start the microphone' }).click();
  await expect(page.getByTestId('ai-sound-mic')).toHaveText('Microphone on');
  await page.getByRole('button', { name: 'Catch a sound' }).click();
  await expect(page.getByText('Make the sound now.')).toBeVisible();
  await page.getByRole('button', { name: 'Stop the microphone' }).click();
  await expect(page.getByTestId('ai-sound-mic')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start the microphone' })).toBeVisible();
  // Nothing was sent anywhere (a trained-model count would be the only thing, and none was made).
  expect(sent.filter((u) => !u.includes('/count'))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
