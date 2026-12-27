// Chapters of the Mpho and Bona coding adventure (docs/specs/nuggets.md NG-10, NG-11): a path of
// Nuggets in order, in content/nuggets/chapters/<id>.json (facts only: the grade band, the
// ordered Nugget ids, the Build it lesson at the end and review). The words (the chapter's name
// and its setting) are i18n keys nugget_chapter_<id>_title and _setting. Nothing in a chapter is
// ever locked (NG-5): the order is a suggestion, and the Build it stop is a bonus, never a gate.
// Pure checks: the build and the tests use the same ones.
import { z } from 'astro/zod';
import { BANDS, BAND_GRADES, NUGGET_ID, type Band, type Nugget } from './schema';

/** About 15 levels a chapter (NG-10); a chapter is built up level by level. */
export const CHAPTER_MAX = 20;

/** Nugget ids a page under /nuggets/ already uses. */
export const RESERVED_IDS = ['adventure'] as const;

export const chapterSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'chapter ids are lower-case words joined by "-", no numbers'),
    band: z.enum(BANDS),
    /** The levels in the order of the path. */
    nuggets: z.array(z.string().regex(NUGGET_ID)).min(1).max(CHAPTER_MAX),
    /** The lesson that builds Mpho for real: the bonus stop at the end (NG-5, NG-10). */
    build_it: z.string().min(2).nullable().default(null),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type Chapter = z.infer<typeof chapterSchema>;

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of one of a chapter's words. */
export const chapterKey = (id: string, word: 'title' | 'setting'): string =>
  `nugget_chapter_${under(id)}_${word}`;

export interface LessonFact {
  status: string;
  grades: readonly number[];
}

export interface ChapterKnown {
  file: string;
  /** Each Nugget's band and status, and whether its starting program is typed Python. */
  nuggets: ReadonlyMap<string, Pick<Nugget, 'band' | 'status'> & { python?: boolean }>;
  lessons: ReadonlyMap<string, LessonFact>;
  words: Readonly<Record<string, string>>;
}

/** Problems that fail the build for one chapter (raw JSON from its file). */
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
  if (new Set(c.nuggets).size !== c.nuggets.length)
    problems.push(`${at}: a Nugget is listed twice`);
  for (const id of c.nuggets) {
    const n = known.nuggets.get(id);
    if (!n) problems.push(`${at}: Nugget "${id}" not found in content/nuggets`);
    else {
      if (n.band !== c.band)
        problems.push(`${at}: Nugget "${id}" is for ${n.band}, the chapter for ${c.band}`);
      if (published && n.status !== 'published')
        problems.push(`${at}: a published chapter can only list published Nuggets ("${id}")`);
      // NG-12: from Grade 7 the adventure is typed Python first (Show blocks is still there).
      if (c.band === '7-9' && !n.python)
        problems.push(
          `${at}: Grades 7–9 levels start in typed Python: give "${id}" a start.rfa.json with a "python" text`
        );
    }
  }
  if (c.build_it !== null) {
    const lesson = known.lessons.get(c.build_it);
    const grades = BAND_GRADES[c.band as Band];
    if (!lesson) problems.push(`${at}: build_it lesson "${c.build_it}" not found`);
    else {
      if (published && lesson.status !== 'published')
        problems.push(`${at}: a published chapter's build_it lesson must be published`);
      if (grades.length > 0 && !grades.some((g) => lesson.grades.includes(g)))
        problems.push(`${at}: build_it lesson "${c.build_it}" is not for ${c.band}`);
    }
  }
  for (const word of ['title', 'setting'] as const) {
    const key = chapterKey(c.id, word);
    if (known.words[key] === undefined)
      problems.push(`${at}: add "${key}" to content/i18n/en.json`);
  }
  return problems;
}

/** Problems across chapters: a Nugget is on one chapter's path at most. */
export function chaptersProblems(chapters: readonly Pick<Chapter, 'id' | 'nuggets'>[]): string[] {
  const seen = new Map<string, string>();
  const problems: string[] = [];
  for (const c of chapters)
    for (const id of c.nuggets) {
      const other = seen.get(id);
      if (other !== undefined && other !== c.id)
        problems.push(`Nugget "${id}" is in two chapters ("${other}" and "${c.id}")`);
      seen.set(id, c.id);
    }
  return problems;
}

/** The facts the chapter check needs from a lesson's index.md front matter. */
export function lessonFact(markdown: string): LessonFact | null {
  const front = /^---\n([\s\S]*?)\n---/.exec(markdown)?.[1];
  if (front === undefined) return null;
  const status = /^status:\s*([a-z_]+)/m.exec(front)?.[1] ?? 'draft';
  const grades = (/^grades:\s*\[([^\]]*)\]/m.exec(front)?.[1] ?? '')
    .split(',')
    .map((g) => Number(g.trim()))
    .filter((g) => Number.isInteger(g));
  return { status, grades };
}

/**
 * The level to show as "next" on a chapter's path: the first one without all three goals, or
 * none once every level has them. It only marks a level; every level opens (NG-5).
 */
export function nextLevel(ids: readonly string[], stars: (id: string) => number): string | null {
  return ids.find((id) => stars(id) < 3) ?? null;
}

/** A chapter's badge is earned once every level works, at least one star each (NG-10); never a
 * gate (NG-5). */
export const chapterDone = (stars: readonly number[]): boolean =>
  stars.length > 0 && stars.every((n) => n >= 1);
