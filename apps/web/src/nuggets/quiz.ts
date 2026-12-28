// Quiz Nuggets in Cyber, AI Lab and teacher courses (docs/specs/nuggets.md NG-1, NG-8, NG-i2b,
// NG-i3): a Nugget with `"tool": "cyber"`, `"ai"` or `"course"` is a short quiz (2 or 3 questions)
// about one topic or course module, played on the Nugget's own page, with a link to read it first.
// A course Nugget is for teachers only and is practice: it counts towards no SACE PD points until
// SACE confirms (NG-8); a course's points come from its certificate, never from a Nugget. Its words
// (each question and its choices) live in content/i18n like every Nugget's: nugget_<id>_q_one,
// nugget_<id>_q_one_choice_two…
// The three goals (NG-3), read for a quiz: every answer right; right at the first go; and right
// again with the choices mixed up (the "changed input"). Results are kept on the phone with the
// other Nuggets' (progress.ts).
import { z } from 'astro/zod';
import { BANDS, NUGGET_ID, sharedProblems, type NuggetKnown } from './schema';
import { EMPTY, NUGGETS_KEY, readResults, type NuggetResult } from './progress';

/** Words for numbers in i18n keys, which take letters only. */
export const NUMBER_WORDS = ['one', 'two', 'three', 'four'] as const;

export const QUIZ_TOOLS = ['cyber', 'ai', 'course'] as const;
export type QuizTool = (typeof QUIZ_TOOLS)[number];

export const quizNuggetSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'Nugget ids are lower-case words joined by "-", no numbers'),
    tool: z.enum(QUIZ_TOOLS),
    /** What it's about: content/cyber/<id>, content/ai/<id> or content/courses/modules/<id>. */
    topic: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    /** Each question: how many choices it has, and which is right (from 0). */
    questions: z
      .array(
        z
          .object({
            choices: z.number().int().min(2).max(4),
            answer: z.number().int().min(0).max(3)
          })
          .strict()
          .refine((q) => q.answer < q.choices, 'the answer must be one of the choices')
      )
      .min(2)
      .max(3),
    band: z.enum(BANDS),
    team: z.boolean().default(false),
    caps: z.array(z.string()).default([]),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type QuizNugget = z.infer<typeof quizNuggetSchema>;

export const isQuizFile = (raw: unknown): boolean =>
  typeof raw === 'object' &&
  raw !== null &&
  (QUIZ_TOOLS as readonly unknown[]).includes((raw as { tool?: unknown }).tool);

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of a question (choice null) or one of its choices. */
export function quizKey(id: string, question: number, choice: number | null): string {
  const q = `nugget_${under(id)}_q_${NUMBER_WORDS[question] ?? 'one'}`;
  return choice === null ? q : `${q}_choice_${NUMBER_WORDS[choice] ?? 'one'}`;
}

/** A topic or course module a quiz can be about. */
export interface QuizTopicFact {
  published: boolean;
  /** A course module only: the courses that list it, and whether each is published. */
  courses?: readonly { id: string; published: boolean }[];
}

export interface QuizNuggetKnown extends Pick<NuggetKnown, 'folder' | 'words' | 'caps'> {
  /** Every Cyber and AI Lab topic and course module: whether it's published. */
  topics: Readonly<Record<QuizTool, ReadonlyMap<string, QuizTopicFact>>>;
}

/** Where each tool's topics live, for the build's messages. */
const TOPIC_FOLDER: Record<QuizTool, string> = {
  cyber: 'content/cyber',
  ai: 'content/ai',
  course: 'content/courses/modules'
};

/** Practice only (NG-8): a course Nugget never counts towards SACE PD points until SACE confirms. */
export const countsForPoints = (n: Pick<QuizNugget, 'tool'>): boolean => n.tool !== 'course';

/** Problems that fail the build for one quiz Nugget (raw JSON from its folder). */
export function quizNuggetProblems(raw: unknown, known: QuizNuggetKnown): string[] {
  const at = `nugget "${known.folder}"`;
  const parsed = quizNuggetSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const n = parsed.data;
  const problems: string[] = [];
  const topic = known.topics[n.tool].get(n.topic);
  if (!topic) problems.push(`${at}: topic "${n.topic}" not found in ${TOPIC_FOLDER[n.tool]}`);
  else if (n.status === 'published' && !topic.published)
    problems.push(`${at}: a published Nugget can only use a published topic ("${n.topic}" is not)`);
  if (n.tool === 'course') {
    if (n.band !== 'teachers')
      problems.push(`${at}: a course Nugget is for teachers: its band must be "teachers"`);
    const courses = topic?.courses ?? [];
    if (topic && courses.length === 0)
      problems.push(
        `${at}: module "${n.topic}" is in no course, so the Nugget has no page to link to`
      );
    else if (topic && n.status === 'published' && !courses.some((c) => c.published))
      problems.push(`${at}: a published course Nugget needs its module in a published course`);
  }
  n.questions.forEach((q, i) => {
    for (const choice of [null, ...Array.from({ length: q.choices }, (_, c) => c)]) {
      const key = quizKey(n.id, i, choice);
      if (known.words[key] === undefined)
        problems.push(`${at}: add "${key}" to content/i18n/en.json`);
    }
  });
  problems.push(...sharedProblems(n, known));
  return problems;
}

/** The names a quiz's goals are kept under, so the stars read them like a world and a map. */
export const QUIZ_OWN = 'quiz';
export const QUIZ_MIXED = 'mixed';

/** One go at the quiz: whether every answer was right, and whether the choices were mixed up. */
export interface QuizRun {
  right: boolean;
  mixed: boolean;
}

/** The result after one more go: goals once reached stay reached. */
export function addQuizRun(prev: NuggetResult, run: QuizRun): NuggetResult {
  const maps = [...prev.maps];
  if (run.right && !maps.includes(QUIZ_OWN)) maps.push(QUIZ_OWN);
  if (run.right && run.mixed && !maps.includes(QUIZ_MIXED)) maps.push(QUIZ_MIXED);
  return {
    tries: prev.tries + 1,
    works: prev.works || run.right,
    // Right at the very first go on this phone.
    short: prev.short || (run.right && prev.tries === 0),
    maps,
    best: prev.best
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Records a go and returns the Nugget's new result (kept on the phone where it can be). */
export function recordQuizRun(storage: Store | null, id: string, run: QuizRun): NuggetResult {
  const all = readResults(storage);
  const next = addQuizRun(all[id] ?? EMPTY, run);
  try {
    storage?.setItem(NUGGETS_KEY, JSON.stringify({ ...all, [id]: next }));
  } catch {
    // Storage full or blocked: the stars still show for this visit.
  }
  return next;
}

/** The choices in a new order (a fair shuffle), never the same order when there's another. */
export function mixed(order: readonly number[], random: () => number = Math.random): number[] {
  if (order.length < 2) return [...order];
  for (;;) {
    const out = [...order];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j] as number, out[i] as number];
    }
    if (out.some((v, i) => v !== order[i])) return out;
  }
}
