// The brand gallery for the owner (CI-1b, docs/next.md; docs/brand.md §5b): a 360 px screenshot
// of every page of the built site, one per page file (a page made from data, such as a lesson,
// shows its first one), each with the §5b checks that a browser can tick:
//   frame   the shared header, and the bottom menu where the page has one (print views have none;
//           a bare page, shown inside another, has no frame)
//   width   no sideways scrolling at 360 px
//   ink     no heading coloured petrol
//   banner  text on a banner 24 px or larger
//   palette text, background and border colours all from styles/tokens.css (pictures excepted)
// Written to apps/web/dist/gallery/ (index.html, report.json and the pictures) after a build, so
// only the drafts preview carries it (deploy.yml); never part of the production site.
// Usage: npm run build && npm run gallery [-- --limit N]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const PAGES = join(ROOT, 'apps/web/src/pages');
const DIST = join(ROOT, 'apps/web/dist');

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** A page file's route as a pattern over built paths ("/lessons/[id]/" → /^\/lessons\/[^/]+\/$/). */
export function routePattern(file) {
  const path = file
    .replace(/\\/g, '/')
    .replace(/\.astro$/, '')
    .replace(/(^|\/)index$/, '$1');
  const parts = path.split('/').filter(Boolean);
  const body = parts
    .map((p) =>
      /^\[\.\.\.[^\]]+\]$/.test(p)
        ? '.+'
        : p
            .split(/\[[^\]]+\]/)
            .map((bit) => bit.replace(/[.*+?^${}()|\\]/g, (c) => `\\${c}`))
            .join('[^/]+')
    )
    .join('/');
  return new RegExp(`^/${body}${body ? '/?' : ''}$`);
}

/** The built URL path of an html file in dist ("lessons/a/index.html" → "/lessons/a/"). */
export function urlOf(htmlFile) {
  const p = htmlFile.replace(/\\/g, '/');
  if (p === 'index.html') return '/';
  if (p.endsWith('/index.html')) return `/${p.slice(0, -'index.html'.length)}`;
  return `/${p.replace(/\.html$/, '')}`;
}

/**
 * One URL per page file: the file's own path, or for a page made from data the first built path
 * it matches (English before other languages, then in order).
 */
export function pickPages(pageFiles, builtUrls) {
  const urls = [...builtUrls].sort((a, b) => {
    const lang = (u) => (/^\/[a-z]{2}\//.test(u) ? 1 : 0);
    return lang(a) - lang(b) || a.localeCompare(b);
  });
  const out = [];
  for (const file of [...pageFiles].sort()) {
    const re = routePattern(file);
    const url = urls.find((u) => re.test(u));
    if (url) out.push({ file, url });
  }
  return out;
}

/** The palette: every colour in styles/tokens.css, as rgb() strings a browser reports. */
export function palette(tokensCss) {
  const out = new Set(['rgba(0, 0, 0, 0)']);
  for (const m of tokensCss.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    let h = m[1].toLowerCase();
    if (h.length === 3) h = [...h].map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    out.add(`rgb(${r}, ${g}, ${b})`);
  }
  return [...out];
}

// Runs in the page: the checks a browser can make.
function inPage(colours) {
  const petrol = ['rgb(8, 126, 139)', 'rgb(6, 96, 106)', 'rgb(13, 100, 119)', 'rgb(45, 145, 156)'];
  const ok = new Set(colours);
  // Pictures, things marked as real colours, and the code editor's blocks (their MakeCode
  // category colours are an owner decision, brand §2.6) keep their own colours.
  const picture = (el) =>
    el.closest('svg, canvas, img, picture, video, [data-real-colour], [class*="blockly"]');
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(
    (h) => visible(h) && !h.closest('.banner')
  );
  const bannerText = [...document.querySelectorAll('.banner *')].filter(
    (el) =>
      visible(el) &&
      !picture(el) &&
      [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  );
  const offPalette = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (picture(el) || !visible(el)) continue;
    const s = getComputedStyle(el);
    for (const c of [s.color, s.backgroundColor, s.borderTopColor]) {
      const plain = c.replace(/^rgba\((\d+), (\d+), (\d+), 1\)$/, 'rgb($1, $2, $3)');
      if (!ok.has(plain) && !/, 0\)$/.test(plain)) offPalette.add(plain);
    }
  }
  return {
    // A bare page (an editor shown inside another page, data-bare) has no frame on purpose.
    frame:
      document.body.hasAttribute('data-bare') ||
      (!!document.querySelector('header.site-header') &&
        (!!document.querySelector('nav.bottom') || !document.querySelector('.bottom-spacer'))),
    width: document.documentElement.scrollWidth <= window.innerWidth,
    ink: headings.every((h) => !petrol.includes(getComputedStyle(h).color)),
    banner: bannerText.every((el) => parseFloat(getComputedStyle(el).fontSize) >= 24),
    palette: offPalette.size === 0,
    off: [...offPalette].slice(0, 8)
  };
}

const CHECKS = ['frame', 'width', 'ink', 'banner', 'palette'];
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  );

/** Its own style sheet: the site's Content-Security-Policy allows no inline styles. */
export const GALLERY_CSS = `body{margin:0;padding:16px;font-family:system-ui,sans-serif;background:#ffffff;color:#1e2a2c}
h1{font-size:1.5rem}main{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,376px),1fr))}
figure{margin:0;padding:8px;border:1px solid #e1e4e6;border-radius:12px;overflow-wrap:anywhere}
img{display:block;max-inline-size:100%;block-size:auto;border:1px solid #e1e4e6}
ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:4px}
li{padding:0 8px;border-radius:999px;font-size:.8125rem;font-weight:700}
.pass{background:#ffe7a3;color:#3b2e05}.fail{background:#b3261e;color:#ffffff}.off{color:#b3261e;font-size:.875rem}
a{color:#06606a}
`;

export function galleryHtml(rows, made) {
  const passed = rows.filter((r) => CHECKS.every((c) => r.checks?.[c])).length;
  const cards = rows
    .map((r) => {
      const ticks = CHECKS.map(
        (c) =>
          `<li class="${r.checks?.[c] ? 'pass' : 'fail'}">${r.checks?.[c] ? '✓' : '✗'} ${c}</li>`
      ).join('');
      const off = r.checks?.off?.length
        ? `<p class="off">Off the palette: ${esc(r.checks.off.join(', '))}</p>`
        : '';
      const pic = r.image
        ? `<a href="${esc(r.url)}"><img src="${esc(r.image)}" width="360" alt="The page ${esc(r.url)} at 360 px" loading="lazy"></a>`
        : `<p class="off">${esc(r.error ?? 'No picture')}</p>`;
      return `<figure><figcaption><a href="${esc(r.url)}">${esc(r.url)}</a><br><small>${esc(r.file)}</small></figcaption>${pic}<ul>${ticks}</ul>${off}</figure>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Brand gallery · Robots For All</title>
<link rel="stylesheet" href="gallery.css"></head><body>
<h1>Brand gallery</h1>
<p>Every page at 360 px, checked against docs/brand.md §5b. ${passed} of ${rows.length} pages pass every check. Made ${esc(made)}.</p>
<main>
${cards}
</main></body></html>
`;
}

async function main() {
  const limit = Number(process.argv[process.argv.indexOf('--limit') + 1]) || Infinity;
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('Build the site first: npm run build');
  const pageFiles = walk(PAGES)
    .filter((f) => f.endsWith('.astro'))
    .map((f) => relative(PAGES, f));
  const built = walk(DIST)
    .filter((f) => f.endsWith('.html') && !relative(DIST, f).startsWith('gallery'))
    .map((f) => urlOf(relative(DIST, f)));
  const pages = pickPages(pageFiles, built).slice(0, limit);
  const colours = palette(
    ['tokens.css', 'tokens-stage.css']
      .map((f) => readFileSync(join(ROOT, 'apps/web/src/styles', f), 'utf8'))
      .join('\n')
  );

  const port = 4390 + Math.floor(Math.random() * 100);
  const server = spawn(process.execPath, [join(ROOT, 'tests/serve.mjs'), String(port)], {
    stdio: 'ignore'
  });
  const out = join(DIST, 'gallery');
  mkdirSync(out, { recursive: true });
  const { chromium } = await import('playwright');
  // CHROMIUM_PATH: a browser already installed (e.g. /opt/pw-browsers/chromium); CI installs its own.
  const executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const rows = [];
  try {
    await new Promise((r) => setTimeout(r, 800));
    const context = await browser.newContext({
      viewport: { width: 360, height: 780 },
      colorScheme: 'light',
      serviceWorkers: 'block'
    });
    const page = await context.newPage();
    for (const [i, p] of pages.entries()) {
      const image = `p${String(i).padStart(3, '0')}.jpg`;
      try {
        await page.goto(`http://localhost:${port}${p.url}`, { waitUntil: 'load', timeout: 20000 });
        await page.waitForTimeout(300);
        const checks = await page.evaluate(inPage, colours);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        // A tall window rather than a full-page capture, so the fixed bottom menu sits at the
        // bottom of the picture as it does on a phone.
        await page.setViewportSize({ width: 360, height: Math.max(780, Math.min(height, 2400)) });
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(out, image), type: 'jpeg', quality: 60 });
        await page.setViewportSize({ width: 360, height: 780 });
        rows.push({ ...p, image, checks });
      } catch (err) {
        rows.push({ ...p, error: err instanceof Error ? err.message.split('\n')[0] : String(err) });
      }
    }
  } finally {
    await browser.close();
    server.kill();
  }
  const made = new Date().toISOString().slice(0, 16).replace('T', ' ');
  writeFileSync(join(out, 'index.html'), galleryHtml(rows, made));
  writeFileSync(join(out, 'gallery.css'), GALLERY_CSS);
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(rows, null, 2)}\n`);
  const passed = rows.filter((r) => CHECKS.every((c) => r.checks?.[c])).length;
  console.log(`Gallery: ${rows.length} pages, ${passed} pass every check → ${relative(ROOT, out)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
