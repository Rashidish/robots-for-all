// The drafts preview's wipe (docs/deploy.md §8a): a device that kept pages from the site, and
// later fetches the wipe worker on its usual update check, deletes every kept copy and drops
// the service worker, so the next page comes fresh from the network. The built site is served
// here by a small server of the test's own, so /sw.js can change between visits as it does
// when the drafts preview is deployed with WIPE_DEVICES.
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const dist = fileURLToPath(new URL('../../apps/web/dist/', import.meta.url));
const wipeFile = fileURLToPath(new URL('../../apps/web/src/sw/wipe-template.js', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

let server: Server;
let base = '';
let wiping = false;

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    const file =
      path === '/sw.js' && wiping
        ? wipeFile
        : join(dist, path.endsWith('/') ? `${path}index.html` : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const kept = () =>
  window.caches.keys().then(async (keys) => ({
    keys: keys.length,
    workers: (await navigator.serviceWorker.getRegistrations()).length
  }));

test('the wipe worker deletes what the device kept and removes itself', async ({ page }) => {
  test.slow();
  await page.goto(`${base}/`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  expect((await page.evaluate(kept)).keys).toBeGreaterThan(0);

  wiping = true;
  await page.goto(`${base}/`);
  await expect
    .poll(() => page.evaluate(kept).catch(() => null), { timeout: 30_000 })
    .toEqual({ keys: 0, workers: 0 });
});
