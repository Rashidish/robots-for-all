// Teacher courses (teacher PD spec §6, TPD-1): content/courses. A course is content/courses/<id>/
// (course.json, questions.json, sources.md); its modules live once in
// content/courses/modules/<id>/index.md, so a module several courses share is written once (§4.1).
import { z } from 'astro/zod';

export const COURSE_ID = /^[a-z]+(-[a-z]+)*$/;
const ID = z.string().regex(COURSE_ID, 'ids are lower-case words joined by "-"');

/** A multiple-choice question: in a module's checks and in a course's final-check bank. */
export const questionSchema = z
  .object({
    q: z.string().min(5),
    choices: z.array(z.string().min(1)).min(2).max(4),
    answer: z.number().int().min(0)
  })
  .strict()
  .refine((x) => x.answer < x.choices.length, {
    message: 'answer is the number of a choice, counted from 0',
    path: ['answer']
  });
export type Question = z.infer<typeof questionSchema>;

const review = {
  status: z.enum(['draft', 'in_review', 'published']),
  ai_generated: z.boolean(),
  reviewed_by: z.string().min(2).nullable()
};

/** The 10 Professional Teaching Standards (SACE, 2026), by number. */
export const STANDARDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export const moduleSchema = z
  .object({
    id: ID,
    title: z.string().min(3).max(100),
    /** Notional minutes, for the course's hours (PD-6). */
    minutes: z.number().int().min(15).max(180),
    /** CAPS codes the module serves (§4.0), e.g. C.1, R.5, D.2. */
    caps: z.array(z.string().regex(/^[CRD]\.\d{1,2}$/)).default([]),
    /** Professional Teaching Standards the module's outcomes map to (§2). */
    standards: z.array(z.number().int().min(1).max(10)).min(1),
    outcomes: z.array(z.string().min(3)).min(2).max(5),
    /** A few check questions at the end of the module; 70% to pass it. */
    checks: z.array(questionSchema).min(2).max(5),
    ...review
  })
  .strict()
  .refine((x) => x.status !== 'published' || x.reviewed_by !== null, {
    message: 'A published module needs reviewed_by',
    path: ['reviewed_by']
  });
export type CourseModule = z.infer<typeof moduleSchema>;

export const courseSchema = z
  .object({
    id: ID,
    title: z.string().min(3).max(120),
    /** SACE course profile (§2): purpose, outcomes, target group, mode. */
    purpose: z.string().min(10),
    outcomes: z.array(z.string().min(3)).min(2).max(8),
    phase: z.enum(['foundation', 'intermediate', 'senior', 'ai']),
    grades: z.array(z.number().int().min(0).max(12)).min(1),
    /** Notional hours for SACE; the modules' minutes add up to most of it. */
    hours: z.number().min(2).max(40),
    modules: z.array(ID).min(1).max(12),
    final: z
      .object({ count: z.number().int().min(3).max(30), pass_percent: z.literal(70) })
      .strict(),
    /** The practice task (PD-3, §4.1): what to teach before writing the reflection. */
    practice: z.string().min(10).max(400),
    /** SACE endorsement (TPD-5 keeps it current): printed on certificates issued in the dates. */
    endorsement: z
      .object({
        points: z.number().int().min(1).max(60),
        from: z.iso.date(),
        to: z.iso.date(),
        /** SACE's reference for the endorsed activity, printed in the monthly SACE export. */
        reference: z.string().min(1).max(40).optional()
      })
      .strict()
      .refine((e) => e.from <= e.to, { message: 'from comes before to' })
      .nullable()
      .default(null),
    ...review
  })
  .strict()
  .refine((x) => new Set(x.modules).size === x.modules.length, {
    message: 'a module appears once in a course',
    path: ['modules']
  })
  .refine((x) => x.status !== 'published' || x.reviewed_by !== null, {
    message: 'A published course needs reviewed_by',
    path: ['reviewed_by']
  });
export type Course = z.infer<typeof courseSchema>;

export const bankSchema = z.array(questionSchema).min(3);

/** The module body: a worked example, a guided try, the teacher's own try (§4.0 Scaffolded). */
export const MODULE_SECTIONS = ['Example', 'Try together', 'Your turn'] as const;

export function moduleBodyProblems(body: string): string[] {
  const found = [...body.matchAll(/^## (.+)$/gm)].map((m) => (m[1] ?? '').trim());
  const want = [...MODULE_SECTIONS];
  return found.join('|') === want.join('|')
    ? []
    : [`sections must be ${want.map((s) => `"## ${s}"`).join(', ')} in that order`];
}

/** Every problem across a course, its modules and its bank (ids, counts, publishing). */
export function courseProblems(
  course: Course,
  modules: ReadonlyMap<string, CourseModule>,
  bank: readonly Question[]
): string[] {
  const out: string[] = [];
  for (const id of course.modules) {
    const m = modules.get(id);
    if (!m) out.push(`${course.id}: module "${id}" not found in content/courses/modules/`);
    else if (course.status === 'published' && m.status !== 'published')
      out.push(`${course.id}: module "${id}" must be published before the course`);
  }
  if (bank.length < course.final.count)
    out.push(
      `${course.id}: the final check asks ${course.final.count} questions but questions.json has ${bank.length}`
    );
  return out;
}

/** Whether a score passes (70%, PD-4), as whole questions: 7 of 10, 9 of 12, 11 of 15. */
export const passes = (score: number, total: number): boolean =>
  total > 0 && score * 100 >= total * 70;
