// The rubric library (docs/specs/assessment.md §4.3, R21; CAPS Annexure B): rubrics and
// observation checklists a pack or a task can use, printed and used on paper as well as on
// screen. content/assessment-packs/rubrics/<id>.json holds the structure; every word is an i18n
// key in content/i18n, so a rubric reads in every language the site has.
import { z } from 'astro/zod';

const key = z.string().regex(/^[a-z]+(_[a-z]+)+$/, 'an i18n key like rubric_project_plan');

export const rubricSchema = z
  .object({
    format: z.literal('robot-for-all-rubric'),
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    /** A 4-level rubric (Annexure B), or a checklist ticked "seen" or "not yet". */
    kind: z.enum(['rubric', 'checklist']),
    title: key,
    /** One line on how to use it. */
    about: key,
    grades: z.array(z.number().int().min(0).max(12)).min(1),
    /** CAPS codes it assesses, e.g. C.2 or R.5. */
    codes: z.array(z.string().regex(/^[CRD]\.\d{1,2}$/)).default([]),
    criteria: z
      .array(
        z
          .object({
            name: key,
            /** The words for each level, lowest first: 4 for a rubric, none for a checklist. */
            levels: z.array(key)
          })
          .strict()
      )
      .min(2)
      .max(8),
    /** Where it comes from; our own words following Annexure B are checked against it. */
    source: z.string().min(5).max(200),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();
export type Rubric = z.infer<typeof rubricSchema>;

/** Problems that fail CI: the schema, the file name, the levels, and words that don't exist. */
export function rubricProblems(raw: unknown, file: string, words: ReadonlySet<string>): string[] {
  const parsed = rubricSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `rubrics/${file}: ${i.path.join('.')}: ${i.message}`);
  const r = parsed.data;
  const problems: string[] = [];
  const say = (m: string) => problems.push(`rubrics/${file}: ${m}`);
  if (`${r.id}.json` !== file) say(`id "${r.id}" is in the file "${file}"`);
  if (r.status === 'published' && !r.reviewed_by) say('a published rubric needs reviewed_by');
  const want = r.kind === 'rubric' ? 4 : 0;
  const keys = [r.title, r.about];
  for (const c of r.criteria) {
    if (c.levels.length !== want)
      say(`criterion ${c.name} has ${c.levels.length} levels; a ${r.kind} has ${want}`);
    keys.push(c.name, ...c.levels);
  }
  for (const k of keys) if (!words.has(k)) say(`the words "${k}" are not in content/i18n/en.json`);
  return problems;
}
