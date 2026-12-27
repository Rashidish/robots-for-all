// Loads the Nuggets (docs/specs/nuggets.md NG-1) at build time and checks them against the worlds,
// CAPS and words that exist: a broken Nugget fails the build. Returns the Nuggets visible in this
// build (published, or every one on the drafts preview), in the order of their bands, then name.
import en from '../../../../content/i18n/en.json';
import { capsProblems } from '../../../../packages/settings/src/caps-data';
import { worldReview } from '../../../../packages/sim/src/index';
import { encodeChecks } from '../code/lesson-checks';
import { fromFile, toFile } from '../code/files';
import type { Program } from '../../../../packages/blocks/src/index';
import { m } from '../i18n';
import { nuggetParam } from './progress';
import { BANDS, nuggetKey, nuggetProblems, nuggetSchema, type Nugget } from './schema';
import { chapterProblems, chapterSchema, sharedLevels, type Chapter } from './chapter';

const jsonFiles = import.meta.glob<unknown>('../../../../content/nuggets/*/nugget.json', {
  eager: true,
  import: 'default'
});
const startFiles = import.meta.glob<string>('../../../../content/nuggets/*/start.rfa.json', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const worldFiles = import.meta.glob<unknown>('../../../../content/worlds/*.json', {
  eager: true,
  import: 'default'
});
const chapterFiles = import.meta.glob<unknown>('../../../../content/nuggets/chapters/*.json', {
  eager: true,
  import: 'default'
});
// Only the names: a chapter's Build it lesson and its badge must exist.
const lessonIds = new Set(
  Object.keys(import.meta.glob('../../../../content/lessons/*/index.md')).map(
    (p) => p.split('/').at(-2) ?? ''
  )
);
const badgeIds = new Set(
  Object.keys(import.meta.glob('../../../../content/badges/*.json')).map((p) =>
    (p.split('/').at(-1) ?? '').replace(/\.json$/, '')
  )
);

/** The drafts preview shows every Nugget; production only published ones (like lessons). */
const showDrafts = process.env['SHOW_DRAFTS'] !== 'false';

const folderOf = (path: string) => path.split('/').at(-2) ?? '';

function startOf(folder: string): { present: boolean; text?: string; problem?: string } {
  const text = Object.entries(startFiles).find(([p]) => folderOf(p) === folder)?.[1];
  if (text === undefined) return { present: false };
  try {
    fromFile(text);
    return { present: true, text };
  } catch (e) {
    return { present: true, text, problem: e instanceof Error ? e.message : String(e) };
  }
}

/** Every world: whether it's published (a published Nugget only uses published worlds). */
function worlds(): Map<string, { published: boolean }> {
  return new Map(
    Object.values(worldFiles).map((spec) => [
      String((spec as { id?: unknown }).id),
      { published: worldReview(spec).status === 'published' }
    ])
  );
}

/** Every problem in every Nugget and chapter, for the build and the tests. */
export function allNuggetProblems(): string[] {
  const known = { worlds: worlds(), words: en as Record<string, string>, caps: capsProblems };
  const nuggetProblemsList = Object.entries(jsonFiles).flatMap(([file, raw]) =>
    nuggetProblems(raw, { ...known, folder: folderOf(file), start: startOf(folderOf(file)) })
  );
  const nuggets = new Map(
    Object.values(jsonFiles).flatMap((raw) => {
      const n = nuggetSchema.safeParse(raw);
      return n.success
        ? [[n.data.id, { band: n.data.band, published: n.data.status === 'published' }] as const]
        : [];
    })
  );
  const chapterKnown = { nuggets, lessons: lessonIds, badges: badgeIds, words: known.words };
  const chapters = Object.entries(chapterFiles).flatMap(([path, raw]) => {
    const file = (path.split('/').at(-1) ?? '').replace(/\.json$/, '');
    return chapterProblems(raw, { ...chapterKnown, file });
  });
  const parsed = Object.values(chapterFiles).flatMap((raw) => {
    const c = chapterSchema.safeParse(raw);
    return c.success ? [c.data] : [];
  });
  return [...nuggetProblemsList, ...chapters, ...sharedLevels(parsed)];
}

let loaded: Nugget[] | undefined;

/** The Nuggets visible in this build; throws (failing the build) if any has a problem. */
export function getNuggets(): Nugget[] {
  if (loaded) return loaded;
  const problems = allNuggetProblems();
  if (problems.length > 0) throw new Error(`Nugget problems:\n- ${problems.join('\n- ')}`);
  loaded = Object.values(jsonFiles)
    .map((raw) => nuggetSchema.parse(raw))
    .filter((n) => n.status === 'published' || showDrafts)
    .sort(
      (a, b) =>
        BANDS.indexOf(a.band) - BANDS.indexOf(b.band) ||
        nuggetWord(a.id, 'title').localeCompare(nuggetWord(b.id, 'title'))
    );
  return loaded;
}

let chaptersLoaded: Chapter[] | undefined;

/**
 * The chapters visible in this build (published, or every one on the drafts preview), each with
 * only its visible levels, in order of band. getNuggets() has already checked them.
 */
export function getChapters(): Chapter[] {
  if (chaptersLoaded) return chaptersLoaded;
  const visible = new Set(getNuggets().map((n) => n.id));
  chaptersLoaded = Object.values(chapterFiles)
    .map((raw) => chapterSchema.parse(raw))
    .filter((c) => c.status === 'published' || showDrafts)
    .map((c) => ({ ...c, nuggets: c.nuggets.filter((id) => visible.has(id)) }))
    .filter((c) => c.nuggets.length > 0)
    .sort((a, b) => BANDS.indexOf(a.band) - BANDS.indexOf(b.band));
  return chaptersLoaded;
}

/** The chapter a level belongs to and its place (0 first), if it's in one. */
export function chapterOf(id: string): { chapter: Chapter; index: number } | undefined {
  for (const chapter of getChapters()) {
    const index = chapter.nuggets.indexOf(id);
    if (index >= 0) return { chapter, index };
  }
  return undefined;
}

/** One of the chapter's words in the page's language. */
export function chapterWord(id: string, word: 'title' | 'intro'): string {
  const key = `nuggets_chapter_${id.replace(/-/g, '_')}_${word}`;
  return (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;
}

/** The Nugget's starting program file (start.rfa.json), if it has one. */
export const nuggetStart = (id: string): string | undefined => startOf(id).text;

/** One of the Nugget's words in the page's language. */
export function nuggetWord(id: string, word: 'title' | 'goal' | 'tip'): string {
  const key = nuggetKey(id, word);
  return (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;
}

const EMPTY_PROGRAM = {
  version: 1,
  handlers: [
    { type: 'on_start', body: [] },
    { type: 'forever', body: [] }
  ]
} as const;

/**
 * The editor link that opens the Nugget (NG-a): its starting program (or an empty one) under its
 * title, its world, its checks and the Nugget part the editor needs for the three goals.
 */
export function nuggetLink(n: Nugget): string {
  const start = nuggetStart(n.id);
  const title = nuggetWord(n.id, 'title').trim().slice(0, 60);
  const file = start ? fromFile(start) : null;
  const text = toFile(
    title,
    file ? file.program : (EMPTY_PROGRAM as unknown as Program),
    file?.python,
    file?.second
  );
  const bytes = new TextEncoder().encode(text);
  const open = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const ticks = n.band === 'adults' || n.band === 'teachers';
  const nugget = nuggetParam({ id: n.id, short: n.short, ticks, maps: n.maps });
  return `/code/#open=${open}&world=${n.world}&checks=${encodeChecks(n.checks)}&nugget=${nugget}`;
}
