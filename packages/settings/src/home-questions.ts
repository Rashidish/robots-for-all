// National weekly questions for parents (parent engagement PE-2): content/home/questions.json.
// One question a week per grade band, for families whose child is in no class (family groups and
// unlinked parents). A question may point to a lesson's Try at home page. Words go in every
// language the site has; English is required. Only a question a person has reviewed is ever sent.
import { z } from 'astro/zod';

/** The grade bands a child can be in (accounts), without "mixed": a child has one grade. */
export const HOME_BANDS = ['R-2', '3-4', '5-6', '7-9', '10-12'] as const;
export type HomeBand = (typeof HOME_BANDS)[number];

const question = z
  .string()
  .min(10)
  .max(160)
  .refine((q) => q.trim().endsWith('?'), 'one question, ending with "?"');

export const homeQuestionSchema = z
  .object({
    /** The ISO week it is sent in, e.g. 2027-W03. */
    week: z.string().regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/, 'week looks like 2027-W03'),
    band: z.enum(HOME_BANDS),
    /** The question in each language: { "en": "…", "zu": "…" }. */
    question: z.record(z.string().regex(/^[a-z]{2,3}$/), question),
    /** A lesson whose Try at home page goes with the question; null for none. */
    lesson: z.string().nullable(),
    ai_generated: z.boolean(),
    /** Who checked it; null until then, and only a reviewed question is sent. */
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type HomeQuestion = z.infer<typeof homeQuestionSchema>;

const fileSchema = z.object({ questions: z.array(homeQuestionSchema) }).strict();

/** The grades a band covers (Grade R is 0). */
export function bandGrades(band: HomeBand): number[] {
  const [a, b] = band.replace('R', '0').split('-').map(Number);
  return Array.from({ length: (b ?? 0) - (a ?? 0) + 1 }, (_, i) => (a ?? 0) + i);
}

/**
 * Problems that fail the build: one question per band and week, English in every question, only
 * the site's languages, and a lesson that exists, has a Try at home section and fits the band.
 */
export function homeQuestionsProblems(
  raw: unknown,
  languages: readonly string[],
  homeLessons: ReadonlyMap<string, readonly number[]>
): { questions: HomeQuestion[]; problems: string[] } {
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success)
    return {
      questions: [],
      problems: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    };
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const q of parsed.data.questions) {
    const where = `${q.week} ${q.band}`;
    if (seen.has(where)) problems.push(`${where}: only one question per band and week`);
    seen.add(where);
    if (!q.question.en) problems.push(`${where}: the question needs English ("en")`);
    for (const lang of Object.keys(q.question))
      if (!languages.includes(lang))
        problems.push(`${where}: "${lang}" is not a language in content/i18n/languages.json`);
    if (q.lesson) {
      const grades = homeLessons.get(q.lesson);
      if (!grades) problems.push(`${where}: lesson "${q.lesson}" has no Try at home section`);
      else if (!grades.some((g) => bandGrades(q.band).includes(g)))
        problems.push(`${where}: lesson "${q.lesson}" is not for grades ${q.band}`);
    }
  }
  return { questions: parsed.data.questions, problems };
}

/** The ISO week of a date, e.g. 2027-W03 (weeks start on Monday; week 1 holds 4 January). */
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - start) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * The national question for a band in a week, in `lang` (else English), or null: only reviewed
 * questions, unless `unreviewed` (the drafts preview and tests).
 */
export function nationalQuestion(
  questions: readonly HomeQuestion[],
  band: HomeBand,
  week: string,
  lang: string,
  unreviewed = false
): { text: string; lang: string; lesson: string | null } | null {
  const q = questions.find(
    (x) => x.band === band && x.week === week && (unreviewed || x.reviewed_by !== null)
  );
  if (!q) return null;
  const text = q.question[lang] ?? q.question.en ?? '';
  return { text, lang: q.question[lang] ? lang : 'en', lesson: q.lesson };
}
