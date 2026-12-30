// The first-screen size check (all pages revamp APR-10): what a 360 × 640 phone downloads before it
// shows a page's first screen, in normal and lite mode (Save-Data), counted as it would travel
// compressed (gzip for text, as stored for pictures and video).
// Usage: node scripts/first-screen.mjs <buildDir> [--budget] [--md <file>] [page …]
// With --budget, exits with an error when a page is over its budget (PAGES below).
// The service worker is blocked, so what it caches for offline later is not counted: only what
// the page itself asks for while it opens (images below the first screen load lazily, so they
// are left out as the phone leaves them out).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

// Page, normal budget (KB), lite budget (KB). The spec's aim: about 150 KB, 50 KB in lite mode;
// tools (the code editor) have their own budget (about 300 KB on first open).
export const PAGES = [
  ['/', 150, 50],
  ['/lessons/', 150, 50],
  // A lesson's first screen carried 87.6 KB before the revamp (its slides, guide and voice code).
  ['/lessons/p1-crank-01/', 150, 100],
  ['/machines/', 150, 50],
  ['/electronics/', 150, 50],
  // A topic page: 56.2 KB (Machines) and 32.8 KB (Electronics) before the revamp (APR-15).
  ['/machines/gear-train/', 150, 100],
  ['/electronics/microcontroller/', 150, 100],
  ['/badges/', 150, 50],
  ['/about/', 150, 50],
  // My page, the learner's own (APR-18): measured signed out, so the learner code it loads counts;
  // 96.0 KB in both modes before APR-d2's four parts, 100.6 KB after.
  ['/me/', 150, 110],
  // The code editor redesign's Slice 2 (CE-R2, #977) took its first open to about 331 KB.
  ['/code/', 340, 340]
];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm'
};
const TEXT = /\.(html|js|css|svg|json|webmanifest)$/;

function serve(root) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root)) file = join(root, '404.html');
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) file = join(root, '404.html');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, () => ok(server)));
}

/** What one page downloads for its first screen: { kb, files }. */
async function measure(browser, base, root, page, lite) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    reducedMotion: 'no-preference'
  });
  if (lite)
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        value: { saveData: true, effectiveType: '4g' },
        configurable: true
      });
    });
  const tab = await context.newPage();
  const urls = new Set();
  tab.on('request', (r) => {
    const u = new URL(r.url());
    if (u.origin === base) urls.add(u.pathname);
  });
  await tab.goto(base + page, { waitUntil: 'load' });
  // A moment for anything the page asks for straight after it opens.
  await tab.waitForTimeout(800);
  await context.close();
  let bytes = 0;
  for (const p of urls) {
    let file = join(root, decodeURIComponent(p));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) continue;
    const buf = readFileSync(file);
    bytes += TEXT.test(file) ? gzipSync(buf, { level: 9 }).length : buf.length;
  }
  return { kb: bytes / 1024, files: urls.size };
}

const args = process.argv.slice(2);
const root = resolve(args[0] ?? 'apps/web/dist');
const budget = args.includes('--budget');
const mdAt = args.indexOf('--md');
const mdFile = mdAt >= 0 ? args[mdAt + 1] : undefined;
const only = args.slice(1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--md');
const pages = only.length ? PAGES.filter(([p]) => only.includes(p)) : PAGES;

const server = await serve(root);
const base = `http://localhost:${server.address().port}`;
// CHROMIUM_PATH: a Chromium already on the machine, when Playwright's own isn't installed.
const browser = await chromium.launch(
  process.env['CHROMIUM_PATH'] ? { executablePath: process.env['CHROMIUM_PATH'] } : {}
);
let md = '| Page | First screen | Files | Lite mode | Files |\n|---|---|---|---|---|\n';
let over = 0;
for (const [page, normal, liteBudget] of pages) {
  const a = await measure(browser, base, root, page, false);
  const b = await measure(browser, base, root, page, true);
  const flag = (kb, max) => (budget && kb > max ? ` ⚠ over ${max}` : '');
  if (budget && (a.kb > normal || b.kb > liteBudget)) over++;
  md += `| \`${page}\` | ${a.kb.toFixed(1)} KB${flag(a.kb, normal)} | ${a.files} | ${b.kb.toFixed(1)} KB${flag(b.kb, liteBudget)} | ${b.files} |\n`;
}
await browser.close();
server.close();
console.log(md);
if (mdFile) writeFileSync(mdFile, md);
if (over) {
  console.error(`${over} page(s) over their first-screen budget (APR-10).`);
  process.exitCode = 1;
}
