import { describe, expect, it } from 'vitest';
import template from './sw-template.js?raw';
import { precacheList, renderServiceWorker, SHELL_PAGES } from './precache';

describe('precache list', () => {
  const files = [
    'index.html',
    'about/index.html',
    'lessons/index.html',
    'lessons/p1-crank-01/index.html',
    'offline/index.html',
    '_astro/app.abc123.css',
    '_astro/editor-vendor.def456.js',
    '_astro/microbit.ghi789.js',
    'firmware/microbit-v2-micropython-2.1.2.hex',
    'icons/icon-192.png',
    'favicon.svg',
    'manifest.webmanifest',
    'sheets.json',
    'paths.json',
    'code/nugget-goals.json',
    'junior/care/picture.svg',
    'junior/board/picture.svg',
    'junior/mpho.svg',
    'tryit/gear-train.json',
    'tryit-challenges.json',
    '_astro/page-1.a1b2c3.opus',
    'video/home/1-cut.jpg',
    'video/home/1-cut.webp',
    'video/home/1-cut.mp4',
    'badges/ai-trainer.svg',
    'badges/featured-maker.svg',
    'sw.js',
    '404.html'
  ];
  const list = precacheList(files);

  it('includes the shell pages and build assets', () => {
    for (const page of SHELL_PAGES) expect(list).toContain(page);
    expect(list).toContain('/_astro/app.abc123.css');
    expect(list).toContain('/icons/icon-192.png');
    expect(list).toContain('/manifest.webmanifest');
    // Learners record answer sheets offline (answer-sheets Part B).
    expect(list).toContain('/sheets.json');
    // A group's learning path (LW-16).
    expect(list).toContain('/paths.json');
    expect(list).toContain('/code/nugget-goals.json');
    // The machines a lesson's motor drives in the code editor (machines TI-16).
    expect(list).toContain('/tryit/gear-train.json');
    // Board care's Junior picture (board-care BC-2).
    expect(list).toContain('/junior/care/picture.svg');
    expect(list).toContain('/junior/board/picture.svg');
    // Mpho's face on the picture door and in the menu (JT-13, JT-14).
    expect(list).toContain('/junior/mpho.svg');
    expect(list).not.toContain('/tryit-challenges.json');
    // Recorded narration is kept the first time its page plays, not at install (cyber CY-7).
    expect(list).not.toContain('/_astro/page-1.a1b2c3.opus');
    // The landing page's posters and sample badges, never its loops (landing redesign LP-8).
    expect(list).toContain('/video/home/1-cut.webp');
    expect(list).not.toContain('/video/home/1-cut.jpg');
    expect(list).toContain('/badges/ai-trainer.svg');
    expect(list).not.toContain('/video/home/1-cut.mp4');
    expect(list).not.toContain('/badges/featured-maker.svg');
  });

  it('leaves out the code editor and firmware (cached when first used)', () => {
    expect(list).not.toContain('/_astro/editor-vendor.def456.js');
    expect(list).not.toContain('/_astro/microbit.ghi789.js');
    expect(list.some((u) => u.startsWith('/firmware/'))).toBe(false);
  });

  it('leaves out lesson pages (cached on visit or download) and the worker itself', () => {
    expect(list).not.toContain('/lessons/p1-crank-01/');
    expect(list).not.toContain('/sw.js');
  });
});

describe('service worker', () => {
  it('fills in the version and file list, producing valid JavaScript', () => {
    const sw = renderServiceWorker(template, 'v123', ['/', '/offline/']);
    expect(sw).toContain('const VERSION = "v123"');
    expect(sw).toContain('const PRECACHE = ["/","/offline/"]');
    expect(() => new Function(sw)).not.toThrow();
  });

  it('serves saved copies of other same-origin files (templates, images) when offline', () => {
    expect(template).toContain('caches.match(request).then((cached) => cached || fetch(request))');
  });

  it('keeps Electronics topic pictures once the lab library has fetched them (EL-19)', () => {
    expect(template).toContain('\\/picture\\.svg$/.test(url.pathname)');
    expect(template).toMatch(
      /picture\\\.svg\$\/\.test\(url\.pathname\)\) \{\n\s+event\.respondWith\(\n\s+fromNetworkAndStore\(request, PAGES_CACHE\)/
    );
  });

  it('never answers or stores account data (/db/, ADR-0017)', () => {
    expect(template).toMatch(/pathname\.startsWith\('\/db\/'\)\) return;/);
    expect(template).toMatch(/pathname\.startsWith\('\/cert\/'\)\) return;/);
    expect(template).toMatch(/pathname\.startsWith\('\/signin\/'\)\) return;/);
    // Learners' code and photos (submissions §7): never kept in the offline cache.
    expect(template).toMatch(/pathname\.startsWith\('\/files\/'\)\) return;/);
    // Kit store payments (ADR-0027): the shop service answers, never the offline cache.
    expect(template).toMatch(/pathname\.startsWith\('\/shop\/'\)\) return;/);
    // Foundation lessons (ADR-0028): locked to members, never in the shared cache.
    expect(template).toMatch(/pathname\.startsWith\('\/lesson-store\/'\)\) return;/);
  });

  it('only handles same-origin GET requests', () => {
    expect(template).toContain("request.method !== 'GET'");
    expect(template).toContain('url.origin !== self.location.origin');
  });
});

describe('esptool-js (EL-j2d)', () => {
  it('is never part of the install download', () => {
    expect(precacheList(['_astro/esptool.AbC123.js', '_astro/app.x.js'])).toEqual([
      ...SHELL_PAGES,
      '/_astro/app.x.js'
    ]);
  });
});

describe('the places table (IR-7b2b2b2)', () => {
  it('is never part of the install download', () => {
    expect(precacheList(['_astro/zaplaces.Xy12.js', '_astro/app.x.js'])).toEqual([
      ...SHELL_PAGES,
      '/_astro/app.x.js'
    ]);
  });
});
