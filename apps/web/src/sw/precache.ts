// Decides which built files the service worker downloads on install (the "app shell").
// Lesson pages are NOT precached: they are cached when visited, or with "Download for offline".
import { LANDING_BADGES } from '../landing-badges';

/** The landing page's pictures (landing redesign LP-8, LP-9): the step posters and the sample
 * badges, so the home page opens offline. The step loops (.mp4) are never downloaded at install. */
const LANDING_FILES = new Set(LANDING_BADGES.map(([id]) => `badges/${id}.svg`));

/** Pages every visitor gets offline, as URL paths. */
export const SHELL_PAGES = [
  '/',
  '/offline/',
  '/about/',
  '/privacy/',
  // The public impact page (impact reporting IR-6, spec §7): small and reviewed, so always offline.
  '/impact/',
  '/lessons/',
  // The Machine and Electronics libraries are in the main menu, so they open offline like Lessons
  // (machines FR-9, electronics EL-12).
  '/machines/',
  '/electronics/'
] as const;

/**
 * Code editor files (M3 spec §5): cached when a learner first opens /code/, not on install,
 * so visitors who never code don't spend data on them. The micro:bit file and USB code
 * (`microbit`) is fetched and cached on the first Download or Send. The face check
 * (`facecheck`, submissions SUB-1c1) is fetched and cached when a learner first adds a photo.
 * esptool-js (`esptool`, EL-j2d) only when someone sets up an ESP32 from this phone. The places
 * table (`zaplaces`, IR-7b2b2b2) only when a foundation's admin opens the map of its members.
 */
export const EDITOR_ASSET =
  /^_astro\/(editor-vendor|blockly|microbit|facecheck|esptool|zaplaces)\./;

/**
 * Recorded narration for Read to me (cyber CY-7): kept on the phone the first time its page plays
 * (a build asset, so the service worker keeps it then), never downloaded at install.
 */
export const NARRATION_AUDIO = /^_astro\/.+\.(opus|ogg|mp3|m4a)$/;

/** Turns built file paths (relative to dist, using "/") into the precache URL list. */
export function precacheList(distFiles: readonly string[]): string[] {
  const assets = distFiles
    .filter(
      (f) =>
        (f.startsWith('_astro/') && !EDITOR_ASSET.test(f) && !NARRATION_AUDIO.test(f)) ||
        f.startsWith('icons/') ||
        f === 'favicon.svg' ||
        /^video\/home\/[a-z0-9-]+\.webp$/.test(f) || // the posters the hero shows
        LANDING_FILES.has(f) ||
        f === 'manifest.webmanifest' ||
        // Answer sheet codes, so learners can record a sheet offline (answer-sheets Part B).
        f === 'sheets.json' ||
        // Learning paths, so a group's next lesson shows on the learner's page offline (LW-16).
        f === 'paths.json' ||
        // Nuggets' goals for the code editor's mission strip (code editor redesign CE-3).
        f === 'code/nugget-goals.json' ||
        // Board care's Junior picture (board-care BC-2), at the top of the Junior Code tile.
        f === 'junior/care/picture.svg' ||
        f === 'junior/board/picture.svg' ||
        // Mpho's face on the picture door and in the menu (junior-tab JT-13, JT-14).
        f === 'junior/mpho.svg' ||
        // Try it machines the code editor's motor can drive (machines TI-16): small, so the
        // editor shows them offline.
        /^tryit\/[a-z]+(-[a-z]+)*\.json$/.test(f)
    )
    .map((f) => `/${f}`);
  return [...SHELL_PAGES, ...assets.sort()];
}

/** Fills the service worker template. */
export function renderServiceWorker(template: string, version: string, urls: string[]): string {
  if (!template.includes('__VERSION__') || !template.includes('__PRECACHE__')) {
    throw new Error('Service worker template is missing its placeholders');
  }
  return template
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace('__PRECACHE__', JSON.stringify(urls));
}

/** Headers added to the drafts preview's _headers by the wipe (docs/deploy.md §8a). Browsers ask
 * for /sw.js without their cache on every update check, so this clears the device's HTTP cache
 * for the site then; "no-store" makes sure the wipe worker itself is never kept. */
export const WIPE_HEADERS = `
# The wipe (drafts preview only; docs/deploy.md §8a), added at build by the service worker step.
/sw.js
  ! Cache-Control
  Clear-Site-Data: "cache"
  Cache-Control: no-store
`;
