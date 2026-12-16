// A short video with a hand-in (submissions SUB-6b2a, spec §3.3): shown only when the database
// says video is allowed here; sound off unless the learner turns it on (with the reminder); the
// clip is recorded from the camera (here a moving picture drawn on a canvas), checked for faces
// with the real model and sent to /files/video with its details. /db/ and /files/ are faked.
// Real phones and real faces are checked by people (test plan B359).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';

async function signedIn(page: Page, allowed: boolean) {
  const clips: { header: string; bytes: number }[] = [];
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const url = route.request().url();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        url.endsWith('/my_video_rules')
          ? [{ allowed, sound_locked: false, label_test: true, max_clips: 1 }]
          : url.endsWith('/my_hand_ins')
            ? []
            : url.endsWith('/face_blur_on')
              ? true
              : 1
      )
    });
  });
  await page.route('**/files/upload', (route) =>
    route.fulfill({ status: 201, contentType: 'application/json', body: '{}' })
  );
  await page.route('**/files/video', (route) => {
    const req = route.request();
    clips.push({
      header: req.headers()['x-rfa-video'] ?? '',
      bytes: req.postDataBuffer()?.length ?? 0
    });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });
  // The camera: a moving brown picture with dark bars (no faces), from a canvas.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 480;
      const g = c.getContext('2d');
      let x = 0;
      setInterval(() => {
        if (!g) return;
        g.fillStyle = '#8a6d4a';
        g.fillRect(0, 0, 640, 480);
        g.fillStyle = '#333';
        g.fillRect((x += 8) % 640, 200, 80, 120);
      }, 40);
      return c.captureStream(25);
    };
  });
  await page.goto('/class/');
  await page.evaluate(
    async ({ id, token }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Sipho M',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    },
    { id: LEARNER, token: TOKEN }
  );
  return clips;
}

test('no video section unless the database allows video here', async ({ page }) => {
  await signedIn(page, false);
  // Listen before the page opens: the answer can come back before the page is drawn.
  const read = page.waitForResponse((r) => r.url().endsWith('/my_video_rules'));
  await page.goto('/lessons/p1-gear-01/hand-in/');
  await expect(page.getByText('Photograph the robot, not people.')).toBeVisible();
  await read;
  await expect(page.getByRole('heading', { name: 'A short video (optional)' })).toHaveCount(0);
});

test('a learner records a short silent clip, checked for faces, and hands it in', async ({
  page
}) => {
  test.setTimeout(120_000);
  const clips = await signedIn(page, true);
  await page.goto('/lessons/p1-gear-01/hand-in/');
  await expect(page.getByRole('heading', { name: 'A short video (optional)' })).toBeVisible();
  await expect(page.getByText(/A 15-second clip is about/)).toBeVisible();

  // Sound is off by default; turning it on shows the reminder.
  const sound = page.getByRole('checkbox', { name: 'Record sound' });
  await expect(sound).not.toBeChecked();
  await sound.check();
  await expect(page.getByText("Sound is on. Don't say names.")).toBeVisible();
  await sound.uncheck();

  await page.getByRole('button', { name: 'Record a video' }).click();
  await expect(page.getByText(/Recording… \d+ seconds left/)).toBeVisible();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/No faces seen/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Record again' })).toBeVisible();

  // The lesson needs a photo as well before it can be handed in.
  const photo = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#8a6d4a';
    g.fillRect(0, 0, 400, 300);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return [...new Uint8Array(await (blob as Blob).arrayBuffer())];
  });
  await page
    .getByRole('listitem')
    .filter({ hasText: 'The whole robot' })
    .locator('input[type=file]:not([capture])')
    .setInputFiles({ name: 'robot.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo) });
  await expect(page.getByText('No faces found')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Hand in' }).click();
  await expect.poll(() => clips.length, { timeout: 15_000 }).toBe(1);
  const [clip] = clips;
  const header = JSON.parse(clip?.header ?? '{}') as Record<string, unknown>;
  expect(header).toMatchObject({
    position: 19,
    has_audio: false,
    face_check: 'passed',
    source: 'camera'
  });
  expect(Number(header['duration_s'])).toBeGreaterThan(0);
  expect(Number(header['duration_s'])).toBeLessThanOrEqual(15);
  expect(clip?.bytes).toBeGreaterThan(0);
  expect(clip?.bytes).toBeLessThanOrEqual(2_097_152);
});
