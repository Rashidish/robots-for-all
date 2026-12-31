// Measures what a phone downloads for one page of a static build.
// Usage: node scripts/measure-build.mjs <buildDir> <pagePath> <label> [budgetKB]
// With a budget, exits with an error when the page's gzip total is larger (CLAUDE.md §9.6).
// Follows <script src>, <link href>, any other same-origin .js/.css referenced in the HTML, and static JS imports.
import { readFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { gzipSync, brotliCompressSync } from 'node:zlib';

const [buildDir, pagePath, label, budget] = process.argv.slice(2);
const root = resolve(buildDir);
const pageFile = join(root, pagePath, 'index.html');
const seen = new Map();
// The face check (submissions SUB-1c1) loads only when a learner adds a photo, and the media
// client only when someone joins voice or a live session (Build together §5, ADR-0022), never with
// the page: each has its own budget (scripts/measure-facecheck.mjs, scripts/measure-ontap.mjs).
// esptool-js loads only when someone sets up an ESP32 from this phone (EL-j2d).
// The places table loads only when a foundation's admin opens the map (IR-7b2b2b2).
const ON_TAP = /[\\/]_astro[\\/](facecheck|livekit-client|esptool|zaplaces)\./;

function add(file) {
  if (seen.has(file) || !existsSync(file) || ON_TAP.test(file)) return;
  const buf = readFileSync(file);
  seen.set(file, buf);
  if (file.endsWith('.js')) {
    const src = buf.toString('utf8');
    // Static imports, and dynamic import("...") too: a page that loads code after it opens
    // still makes the learner download it.
    for (const m of src.matchAll(/(?:import|from)\s*\(?\s*["'`]([^"'`]+\.js)["'`]/g)) {
      const spec = m[1];
      add(spec.startsWith('/') ? join(root, spec) : resolve(dirname(file), spec));
    }
    // Vite's preload list (__vite__mapDeps): files a dynamic import fetches with it, relative to
    // the site root ("_astro/…").
    for (const list of src.matchAll(/__vite__mapDeps[^\n]*?\[((?:"[^"]+",?)+)\]/g)) {
      for (const m of list[1].matchAll(/"([^"]+\.(?:js|css))"/g)) add(join(root, m[1]));
    }
  }
}

const html = readFileSync(pageFile, 'utf8');
seen.set(pageFile, Buffer.from(html));
for (const m of html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)=["']([^"']+)["'][^>]*>/g)) {
  const ref = m[1];
  if (/^https?:/.test(ref)) {
    console.error(`THIRD-PARTY REQUEST: ${ref}`);
    process.exitCode = 1;
    continue;
  }
  if (!/\.(js|css)$/.test(ref)) continue;
  add(ref.startsWith('/') ? join(root, ref) : resolve(dirname(pageFile), ref));
}
// Any other same-origin .js/.css the page points at: inline import("..."), Astro islands
// (component-url / renderer-url), etc.
for (const m of html.matchAll(/["'(](\/[^"'()\s]+\.(?:js|css))["')]/g)) add(join(root, m[1]));

const rows = { html: [0, 0, 0], js: [0, 0, 0], css: [0, 0, 0] };
for (const [file, buf] of seen) {
  const kind = file.endsWith('.js') ? 'js' : file.endsWith('.css') ? 'css' : 'html';
  rows[kind][0] += buf.length;
  rows[kind][1] += gzipSync(buf, { level: 9 }).length;
  rows[kind][2] += brotliCompressSync(buf).length;
}
const total = [0, 1, 2].map((i) => rows.html[i] + rows.js[i] + rows.css[i]);
const kb = (n) => (n / 1024).toFixed(1);

let md = `### ${label}: \`${pagePath}\`\n\n| | Files | Raw KB | Gzip KB | Brotli KB |\n|---|---|---|---|---|\n`;
for (const k of ['html', 'js', 'css']) {
  const n = [...seen.keys()].filter((f) =>
    k === 'html' ? f.endsWith('.html') : f.endsWith(`.${k}`)
  ).length;
  md += `| ${k.toUpperCase()} | ${n} | ${kb(rows[k][0])} | ${kb(rows[k][1])} | ${kb(rows[k][2])} |\n`;
}
md += `| **Total** | ${seen.size} | ${kb(total[0])} | **${kb(total[1])}** | ${kb(total[2])} |\n\n`;
console.log(md);
console.log(
  JSON.stringify({
    label,
    page: pagePath,
    gzipBytes: total[1],
    brotliBytes: total[2],
    jsGzipBytes: rows.js[1]
  })
);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
if (budget) {
  const limit = Number(budget) * 1024;
  if (total[1] > limit) {
    console.error(`OVER BUDGET: ${label} is ${kb(total[1])} KB gzip; the limit is ${budget} KB.`);
    process.exitCode = 1;
  } else {
    console.log(`Within budget: ${kb(total[1])} KB of ${budget} KB.`);
  }
}
