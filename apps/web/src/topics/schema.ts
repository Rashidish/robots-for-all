// The shared topic engine (machines spec §6, electronics spec §6): Machines and Electronics topics
// use one format, checks and pages; each content kind has its own families, folder and route.
import { z } from 'astro/zod';

/** The most words a card may have: it opens inside a lesson on a small phone (machines FR-3). */
export const CARD_MAX_WORDS = 40;

/** The most words a "From history" fact may have: one brief fact (owner, 2026-11-29). */
export const HISTORY_MAX_WORDS = 25;

/** One brief historical fact, with a year where there is one (required; owner, 2026-11-29). */
export const historyField = () =>
  z
    .string()
    .min(10)
    .refine((t) => wordCount(t) <= HISTORY_MAX_WORDS, {
      message: `a history fact has at most ${HISTORY_MAX_WORDS} words`
    });

/** The body's `##` sections, in order (machines FR-2). Stand-ins come from the front matter. */
export const TOPIC_SECTIONS = ['How it works', 'Try it'] as const;

export const topicIdSchema = (what: string) =>
  z
    .string()
    .regex(/^[a-z]+(-[a-z]+)*$/, `${what} ids are lower-case words joined by "-", like gear-train`);

/**
 * A CAPS Coding and Robotics code: the 2021 draft's `<strand>.<grade>.<term>` for Grades 4–6
 * (docs/caps-intermediate-senior-codes.md), or the gazetted C.1–C.7, R.1–R.7, D.1–D.10 for
 * Grades 7–9 (docs/caps-senior-codes.md).
 */
export const CAPS_CODE = /^((AC|RS|IE|AS|PAT)\.[4-6]\.[1-4]|C\.[1-7]|R\.[1-7]|D\.([1-9]|10))$/;

/** Problems with a topic's CAPS codes read with its grades: each code must fit one of them. */
export function capsGradeProblems(caps: readonly string[], grades: readonly number[]): string[] {
  const problems: string[] = [];
  for (const code of caps) {
    if (!CAPS_CODE.test(code)) continue; // the code's form is checked on its own
    const draft = /^[A-Z]+\.(\d)\.\d$/.exec(code);
    if (draft) {
      if (!grades.includes(Number(draft[1])))
        problems.push(`${code} is a Grade ${draft[1]} code: add Grade ${draft[1]} or remove it`);
    } else if (!grades.some((g) => g >= 7 && g <= 9)) {
      problems.push(`${code} is a Senior Phase code (Grades 7–9): the topic has none of them`);
    }
  }
  return problems;
}

const lessonId = z.string().regex(/^p[1-3]-[a-z]+-\d{2}$/, 'lesson ids look like p1-crank-01');

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

const card = () =>
  z
    .string()
    .min(10)
    .refine((t) => wordCount(t) <= CARD_MAX_WORDS, {
      message: `a card has at most ${CARD_MAX_WORDS} words`
    });

// strict: an unquoted comma in YAML's { item: …, note: a, b } would otherwise lose words.
const standIns = () =>
  z.array(z.object({ item: z.string().min(2), note: z.string().min(2).optional() }).strict());

/** The fields every topic has; `id` is the kind's own id schema. */
export function topicFields<F extends readonly [string, ...string[]]>(
  families: F,
  id: z.ZodString
) {
  return {
    id,
    title: z.string().min(3).max(60),
    family: z.enum(families),
    grades: z.array(z.number().int().min(1).max(12)).min(1),
    /** The short card shown inside lessons: at most CARD_MAX_WORDS words. */
    card: card(),
    /** Alt text for picture.svg in the topic folder (a picture without words). */
    picture_alt: z.string().min(5).max(300),
    /** Free or cheap things that work instead of the real part. */
    stand_ins: standIns().min(1),
    real_part: z.string().min(2),
    /** One brief historical fact, shown in a "From history" box (required). */
    history: historyField(),
    /** Topic lessons, in order: ordinary lessons that teach this topic. */
    lessons: z.array(lessonId).default([]),
    /** Topics worth doing first: suggestions only, never a block (machines FR-8). */
    learn_first: z.array(id).default([]),
    related: z.array(id).default([]),
    syllabus_links: z
      .array(z.object({ subject: z.string().min(2), topic: z.string().min(2) }))
      .default([]),
    /** CAPS codes for its grades: RS.6.3 (Grades 4–6, 2021 draft) or R.3, D.7 (Grades 7–9). */
    caps: z
      .array(z.string().regex(CAPS_CODE, 'CAPS codes look like RS.4.1 (Grades 4–6) or R.3 (7–9)'))
      .default([]),
    safety: z.object({
      adult_help: z.boolean(),
      notes: z.array(z.string().min(5)).min(1)
    }),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  };
}

/** The rules every topic keeps, whatever its kind. */
export function topicRules<
  T extends {
    id: string;
    status: string;
    reviewed_by: string | null;
    learn_first: string[];
    related: string[];
    caps: string[];
    grades: number[];
  }
>(schema: z.ZodType<T>) {
  return schema
    .superRefine((t, ctx) => {
      for (const message of capsGradeProblems(t.caps, t.grades))
        ctx.addIssue({ code: 'custom', message, path: ['caps'] });
    })
    .refine((t) => t.status !== 'published' || t.reviewed_by !== null, {
      message: 'A published topic needs reviewed_by (a person must review it first)',
      path: ['reviewed_by']
    })
    .refine((t) => !t.learn_first.includes(t.id) && !t.related.includes(t.id), {
      message: 'A topic cannot link to itself',
      path: ['learn_first']
    });
}

/** Problems with the body's `##` sections: TOPIC_SECTIONS, in order, nothing else. */
export function checkSections(body: string): string[] {
  const found = [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1] ?? '');
  const want: readonly string[] = TOPIC_SECTIONS;
  if (found.length === want.length && found.every((h, i) => h === want[i])) return [];
  return [`body sections must be ${want.map((s) => `"## ${s}"`).join(', ')} in order`];
}

/** Problems with links between topics and to lessons; `folder` names the kind's content folder. */
export function linkProblems(
  topics: readonly { id: string; learn_first: string[]; related: string[]; lessons: string[] }[],
  lessonIds: ReadonlySet<string>,
  folder = 'machines'
): string[] {
  const ids = new Set(topics.map((t) => t.id));
  const problems: string[] = [];
  for (const t of topics) {
    for (const other of [...t.learn_first, ...t.related]) {
      if (!ids.has(other)) {
        problems.push(`${t.id}: topic "${other}" not found in content/${folder}/`);
      }
    }
    for (const lesson of t.lessons) {
      if (!lessonIds.has(lesson)) problems.push(`${t.id}: lesson "${lesson}" not found`);
    }
  }
  // "Learn first" must never go round in a circle: a learner could never find where to start.
  const next = new Map(topics.map((t) => [t.id, t.learn_first]));
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      problems.push(`learn_first goes round in a circle: ${[...path, id].join(' → ')}`);
      return;
    }
    state.set(id, 'visiting');
    for (const n of next.get(id) ?? []) visit(n, [...path, id]);
    state.set(id, 'done');
  };
  for (const t of topics) visit(t.id, []);
  return problems;
}

/** Lessons whose list of parts names this topic ("Used in"): worked out, never typed by hand. */
export function lessonsUsing<L>(
  topic: string,
  lessons: readonly L[],
  parts: (l: L) => readonly string[]
): L[] {
  return lessons.filter((l) => parts(l).includes(topic));
}

/** The translated words of a topic (machines FR-10); facts always come from the English topic. */
export const topicTranslationFields = {
  title: z.string().min(2).max(80),
  card: card(),
  picture_alt: z.string().min(5).max(300),
  stand_ins: standIns().default([]),
  real_part: z.string().min(2),
  history: historyField(),
  safety_notes: z.array(z.string().min(3)).default([]),
  /** Which English text this translates: `npm run translation-hash -- <topic id>`. */
  translated_from: z.string().regex(/^[0-9a-f]{16}$/, 'translated_from is 16 hex characters'),
  status: z.enum(['draft', 'in_review', 'published']),
  ai_generated: z.boolean(),
  reviewed_by: z.string().min(2).nullable()
};

export const publishedNeedsReviewer = {
  check: (t: { status: string; reviewed_by: string | null }) =>
    t.status !== 'published' || t.reviewed_by !== null,
  message: 'A published translation needs reviewed_by (a reviewer who reads the language)'
};

/** Problems with a topic translation: its words must line up with the English topic. */
export function translationProblems(
  english: {
    stand_ins: { note?: string | undefined }[];
    safety: { notes: string[] };
    history?: string | undefined;
  },
  englishBody: string,
  t: {
    stand_ins: { note?: string | undefined }[];
    safety_notes: string[];
    history?: string | undefined;
  },
  body: string
): string[] {
  const problems: string[] = [];
  if (t.stand_ins.length !== english.stand_ins.length)
    problems.push(
      `stand_ins: the English topic has ${english.stand_ins.length}, this has ${t.stand_ins.length}`
    );
  t.stand_ins.forEach((s, i) => {
    const en = english.stand_ins[i];
    if (en && Boolean(en.note) !== Boolean(s.note))
      problems.push(`stand_ins[${i}]: has a note only if the English stand-in has one`);
  });
  if (t.safety_notes.length !== english.safety.notes.length)
    problems.push(
      `safety_notes: the English topic has ${english.safety.notes.length}, this has ${t.safety_notes.length}`
    );
  if (Boolean(english.history) !== Boolean(t.history))
    problems.push('history: give it when, and only when, the English topic has one');
  const count = (b: string) => [...b.matchAll(/^##\s+/gm)].length;
  if (count(body) !== count(englishBody))
    problems.push(
      `the body has ${count(body)} "##" sections; the English topic has ${count(englishBody)} (same order)`
    );
  return problems;
}

/** Grades as a short label: "4–9" when they run on, else "4, 6, 8". */
export function gradeRange(grades: readonly number[]): string {
  const g = [...grades].sort((a, b) => a - b);
  const first = g[0];
  const last = g.at(-1);
  if (first === undefined || last === undefined) return '';
  if (g.length === 1) return String(first);
  return last - first === g.length - 1 ? `${first}–${last}` : g.join(', ');
}
