// Photos of the build (submissions SUB-1c1, spec §3.2): a learner adds a guided shot; the phone
// shrinks it, runs the face check (the real model, loaded from our own domain) and removes its
// EXIF data before it is kept; the upload says which shot and what the face check found.
// /db/ and /files/ are faked. Real faces are checked by people (test plan B134).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';

async function signedIn(page: Page, faceBlur = true) {
  const uploads: { meta: string; bytes: Buffer }[] = [];
  const models: string[] = [];
  await page.route('**/db/rest/v1/rpc/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        route.request().url().endsWith('/my_hand_ins')
          ? []
          : route.request().url().endsWith('/face_blur_on')
            ? faceBlur
            : 1
      )
    })
  );
  await page.route('**/files/upload', (route) => {
    const req = route.request();
    uploads.push({
      meta: req.headers()['x-rfa-upload'] ?? '',
      bytes: req.postDataBuffer() ?? Buffer.alloc(0)
    });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });
  page.on('request', (r) => {
    if (r.url().includes('/models/')) models.push(new URL(r.url()).pathname);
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

  return { uploads, models };
}

test('a learner adds a photo: shrunk, checked for faces, EXIF removed, then handed in', async ({
  page
}) => {
  test.setTimeout(90_000);
  const { uploads, models } = await signedIn(page);
  await page.goto('/lessons/p1-gear-01/hand-in/');
  await expect(page.getByText('Photograph the robot, not people.')).toBeVisible();
  await expect(page.getByText('The whole robot')).toBeVisible();
  await expect(page.getByText('Close-up of the mechanism')).toBeVisible();
  // One photo is needed, so Hand in waits for it.
  await expect(page.getByRole('button', { name: 'Hand in' })).toBeDisabled();
  expect(models).toEqual([]); // the face check loads only when a photo is added

  // A 3000 × 2000 JPEG with an EXIF block, as a phone camera makes.
  const photo = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    const grad = g.createLinearGradient(0, 0, 3000, 2000);
    grad.addColorStop(0, '#c49a6c');
    grad.addColorStop(1, '#6b4f2e');
    g.fillStyle = grad;
    g.fillRect(0, 0, 3000, 2000);
    g.fillStyle = '#333';
    for (let i = 0; i < 40; i++) g.fillRect(200 + i * 60, 600 + (i % 5) * 80, 40, 400);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.95));
    const jpeg = new Uint8Array(await (blob as Blob).arrayBuffer());
    const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...new Array<number>(40).fill(7)];
    const seg = [0xff, 0xe1, 0, exif.length + 2, ...exif];
    return [...jpeg.slice(0, 2), ...seg, ...jpeg.slice(2)];
  });
  expect(photo.slice(2, 4)).toEqual([0xff, 0xe1]);

  await page
    .getByRole('listitem')
    .filter({ hasText: 'The whole robot' })
    .locator('input[type=file]:not([capture])')
    .setInputFiles({ name: 'robot.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo) });
  await expect(page.getByText('No faces found')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('img', { name: 'Your photo: The whole robot' })).toBeVisible();
  expect(models).toContain('/models/blazeface-back-1/model.json');

  await page.getByRole('button', { name: 'Hand in' }).click();
  await expect.poll(() => uploads.length, { timeout: 15_000 }).toBe(1);
  const [up] = uploads;
  const meta = JSON.parse(up?.meta ?? '{}') as {
    type: string;
    position: number;
    meta: Record<string, string>;
  };
  expect(meta.type).toBe('photo');
  expect(meta.position).toBe(9);
  expect(meta.meta).toMatchObject({
    face_check: 'passed',
    shot: 'whole',
    source: 'gallery',
    description: 'The whole robot'
  });
  const bytes = up?.bytes ?? Buffer.alloc(0);
  expect(bytes.length).toBeLessThanOrEqual(153_600);
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
  expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
  expect(bytes.includes(Buffer.from('EXIF'))).toBe(false);
  expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
  // Shrunk to a long edge of 1280 px.
  const size = await page.evaluate(
    async (b) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/webp' }));
      return [bmp.width, bmp.height];
    },
    [...bytes]
  );
  expect(Math.max(...size)).toBeLessThanOrEqual(1280);
});

test('with the face blur switched off in the back office, photos are kept as taken', async ({
  page
}) => {
  const { uploads, models } = await signedIn(page, false);
  const read = page.waitForResponse((r) => r.url().endsWith('/face_blur_on'));
  await page.goto('/lessons/p1-gear-01/hand-in/');
  await read;
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#8a6';
    g.fillRect(0, 0, 640, 480);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return [...new Uint8Array(await (blob as Blob).arrayBuffer())];
  });
  await page
    .getByRole('listitem')
    .filter({ hasText: 'The whole robot' })
    .locator('input[type=file]:not([capture])')
    .setInputFiles({ name: 'robot.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) });
  await expect(page.getByText('Face blur is off: faces are kept')).toBeVisible();
  await page.getByRole('button', { name: 'Hand in' }).click();
  await expect.poll(() => uploads.length, { timeout: 15_000 }).toBe(1);
  expect(JSON.parse(uploads[0]?.meta ?? '{}')).toMatchObject({ meta: { face_check: 'off' } });
  expect(models).toEqual([]); // the face check was never downloaded
});
