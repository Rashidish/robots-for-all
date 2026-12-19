// Learning paths (learn your way LW-14): short ordered lists of lessons leading to something to
// show, in content/paths/<id>/path.json (facts only: level, interests, kit, lessons, badge). The words
// (name and what you make) are i18n keys path_<id>_name and path_<id>_about, so they translate like
// the rest of the site. Pure checks: the build and the tests use the same ones.
import { z } from 'astro/zod';
import { LEVELS } from '../lessons/levels';
import { INTERESTS, KITS, type Kit } from '../lessons/you-filters';

/** Letters only, joined by "-": a path's words are keys like path_robot_pet_name. */
export const PATH_ID = /^[a-z]+(-[a-z]+)*$/;

export const pathSchema = z
  .object({
    id: z.string().regex(PATH_ID, 'path ids are lower-case words joined by "-", no numbers'),
    level: z.enum(LEVELS),
    interests: z.array(z.enum(INTERESTS)).default([]),
    /** The most the path needs: no lesson in it may need more (LW-12's kits). */
    kit: z.enum(KITS),
    /** The lessons, in order. */
    lessons: z
      .array(z.string().regex(/^p[1-3]-[a-z]+-\d{2}$/))
      .min(2)
      .max(12),
    /** Its badge (LW-15): a content/badges file whose rule is lessons_all with these lessons. */
    badge: z.string().regex(PATH_ID),
    /** A family path (LW-18): every lesson in it has family roles. */
    family: z.boolean().default(false),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type LearningPath = z.infer<typeof pathSchema>;

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of one of a path's words. */
export const pathKey = (id: string, word: 'name' | 'about'): string => `path_${under(id)}_${word}`;

export interface PathKnown {
  folder: string;
  /** Every lesson: its status and the least kit it needs. */
  lessons: ReadonlyMap<string, { status: string; kit: Kit; family?: boolean }>;
  /** The English words (content/i18n/en.json). */
  words: ReadonlySet<string>;
  /** Every badge file: its status and rule (LW-15). */
  badges: ReadonlyMap<string, { status: string; rule: { kind: string; lessons?: unknown } }>;
}

/** Problems that fail the build for one path (raw JSON from its folder; acceptance 7). */
export function pathProblems(raw: unknown, known: PathKnown): string[] {
  const at = `path "${known.folder}"`;
  const parsed = pathSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const p = parsed.data;
  const problems: string[] = [];
  if (p.id !== known.folder) problems.push(`${at}: id "${p.id}" must match the folder name`);
  if (p.status === 'published' && p.reviewed_by === null)
    problems.push(`${at}: a published path needs reviewed_by (a person must review it first)`);
  const seen = new Set<string>();
  for (const id of p.lessons) {
    const lesson = known.lessons.get(id);
    if (seen.has(id)) problems.push(`${at}: lesson "${id}" listed twice`);
    seen.add(id);
    if (!lesson) {
      problems.push(`${at}: lesson "${id}" not found`);
      continue;
    }
    if (p.status === 'published' && lesson.status !== 'published')
      problems.push(`${at}: a published path can only list published lessons ("${id}" is not)`);
    if (p.family && !lesson.family)
      problems.push(`${at}: a family path's lessons all need family roles ("${id}" has none)`);
    if (KITS.indexOf(lesson.kit) > KITS.indexOf(p.kit))
      problems.push(
        `${at}: lesson "${id}" needs ${lesson.kit}, more than the path's kit (${p.kit})`
      );
  }
  const badge = known.badges.get(p.badge);
  if (!badge) problems.push(`${at}: badge "${p.badge}" not found in content/badges`);
  else {
    const list = Array.isArray(badge.rule.lessons) ? (badge.rule.lessons as unknown[]) : [];
    const same =
      badge.rule.kind === 'lessons_all' &&
      list.length === p.lessons.length &&
      p.lessons.every((id) => list.includes(id));
    if (!same)
      problems.push(
        `${at}: badge "${p.badge}" must have the rule lessons_all with exactly the path's lessons`
      );
    if (p.status === 'published' && badge.status !== 'published')
      problems.push(`${at}: a published path needs a published badge ("${p.badge}" is not)`);
  }
  for (const word of ['name', 'about'] as const)
    if (!known.words.has(pathKey(p.id, word)))
      problems.push(`${at}: add "${pathKey(p.id, word)}" to content/i18n/en.json`);
  return problems;
}
