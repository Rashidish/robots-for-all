// Chapters of the Mpho and Bona coding adventure (docs/specs/nuggets.md NG-10, NG-11):
// content/nuggets/chapters/<id>.json, an ordered path of Nugget levels for one grade band, set in
// one South African place, with a Build it bonus stop at the end. Words are i18n keys
// nuggets_chapter_<id>_title and _intro. Pure checks and the level states: no DOM, so they're
// unit-tested and the build uses the same ones.
import { z } from 'astro/zod';
import type { NuggetResult } from './progress';
import { BANDS, NUGGET_ID, type Band } from './schema';

/** The places the chapters are set in (NG-11). */
export const SETTINGS = ['waterhole', 'night-patrol', 'reserve'] as const;

/** A chapter is "about 15 levels" (NG-10): at least 5, at most 20. */
export const LEVELS_MIN = 5;
export const LEVELS_MAX = 20;

export const chapterSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'chapter ids are lower-case words joined by "-"'),
    band: z.enum(BANDS),
    setting: z.enum(SETTINGS),
    /** The levels in order: Nugget ids (content/nuggets/<id>). */
    nuggets: z
      .array(z.string().regex(NUGGET_ID))
      .min(LEVELS_MIN)
      .max(LEVELS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'a level is listed twice' }),
    /** The Build it bonus stop (NG-5, NG-10): a lesson that builds the robot. Never a gate. */
    build: z.string().min(1).nullable(),
    /** The chapter's badge (content/badges/<id>), or null until it's drawn. */
    badge: z.string().min(1).nullable(),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type Chapter = z.infer<typeof chapterSchema>;

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of one of a chapter's words. */
export const chapterKey = (id: string, word: 'title' | 'intro'): string =>
  `nuggets_chapter_${under(id)}_${word}`;

export interface ChapterKnown {
  /** The file's name without .json. */
  file: string;
  /** Every Nugget: its band and whether it's published. */
  nuggets: ReadonlyMap<string, { band: Band; published: boolean }>;
  lessons: ReadonlySet<string>;
  badges: ReadonlySet<string>;
  words: Readonly<Record<string, string>>;
}

/** Problems that fail the build for one chapter file. */
export function chapterProblems(raw: unknown, known: ChapterKnown): string[] {
  const at = `chapter "${known.file}"`;
  const parsed = chapterSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const c = parsed.data;
  const problems: string[] = [];
  if (c.id !== known.file) problems.push(`${at}: id "${c.id}" must match the file name`);
  const published = c.status === 'published';
  if (published && c.reviewed_by === null)
    problems.push(`${at}: a published chapter needs reviewed_by (a person must review it first)`);
  for (const id of c.nuggets) {
    const n = known.nuggets.get(id);
    if (!n) problems.push(`${at}: level "${id}" not found in content/nuggets`);
    else {
      if (n.band !== c.band)
        problems.push(`${at}: level "${id}" is for band ${n.band}, the chapter for ${c.band}`);
      if (published && !n.published)
        problems.push(`${at}: a published chapter can only have published levels ("${id}")`);
    }
  }
  if (c.build !== null && !known.lessons.has(c.build))
    problems.push(`${at}: the Build it lesson "${c.build}" isn't in content/lessons`);
  if (c.badge !== null && !known.badges.has(c.badge))
    problems.push(`${at}: badge "${c.badge}" isn't in content/badges`);
  for (const word of ['title', 'intro'] as const) {
    const key = chapterKey(c.id, word);
    if (known.words[key] === undefined)
      problems.push(`${at}: add "${key}" to content/i18n/en.json`);
  }
  return problems;
}

/** A level in no more than one chapter, so its place on a map is never in doubt. */
export function sharedLevels(chapters: readonly Chapter[]): string[] {
  const seen = new Map<string, string>();
  const problems: string[] = [];
  for (const c of chapters)
    for (const id of c.nuggets) {
      const other = seen.get(id);
      if (other) problems.push(`level "${id}" is in chapters "${other}" and "${c.id}"`);
      else seen.set(id, c.id);
    }
  return problems;
}

export type LevelState = 'done' | 'current' | 'open' | 'locked';

/**
 * Where a learner is on the map (NG-10, NG-5). A level is done once it works (its first star);
 * it opens once the level before it has been tried, whatever the stars, so no star, bonus or
 * Build it step ever stops the next level (acceptance 3). The current level is the first open
 * one not done; later open ones stay open. Without any results only level 1 is open.
 */
export function levelStates(
  ids: readonly string[],
  results: Readonly<Record<string, NuggetResult>>
): LevelState[] {
  let current = false;
  return ids.map((id, i) => {
    const prev = i === 0 ? undefined : ids[i - 1];
    const open = i === 0 || (prev !== undefined && (results[prev]?.tries ?? 0) > 0);
    if (!open) return 'locked';
    if (results[id]?.works) return 'done';
    if (current) return 'open';
    current = true;
    return 'current';
  });
}
