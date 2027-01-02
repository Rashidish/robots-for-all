// Lesson rules (ADR-0004, CLAUDE.md §6). Used by the content collection at build time and by unit tests.
import { z } from 'astro/zod';
import { CAPS_CODE, CAPS_CODE_HINT } from '../../../../packages/settings/src/caps';
import { aiTrainerId } from '../ai/trainers';
import { aiTopicId } from '../aitopics/schema';
import { cyberId } from '../cyber/schema';
import { electronicsId } from '../electronics/schema';
import { machineId } from '../machines/schema';
import { historyField } from '../topics/schema';
import { HOME_STEP, JUNIOR_PHASE, JUNIOR_STEPS, PRIMM_STEPS, stepsFor } from './steps';
import { LEVELS } from './levels';
import { LINE_ART_NAMES } from '../line-art-names';
import { INTERESTS } from './you-filters';

/** The lesson steps live in ./steps (pages' scripts use them without the schema). */
export { HOME_STEP, JUNIOR_PHASE, JUNIOR_STEPS, PRIMM_STEPS, stepsFor } from './steps';

/**
 * A family project's two roles in the same build (learn your way LW-18): what the younger one does
 * (decorate, press the buttons, test) and what the older one does (wire, code, measure). One to
 * four short jobs each.
 */
const familyJobs = z.array(z.string().min(3).max(100)).min(1).max(4);
export const familyRoles = z.object({ younger: familyJobs, older: familyJobs }).strict();

const homeQuestion = z
  .string()
  .min(10)
  .max(160)
  .refine((q) => q.trim().endsWith('?'), 'home_question is one question, ending with "?"');

/**
 * What a lesson asks learners to hand in (submissions spec §3, FR-S2), shown before they start.
 * Shots are the guided photos: an id from SHOT_IDS (named by the site), or a lesson's own shot
 * named in `shot_names` (and in each translation's `shot_names`).
 */
export const SHOT_IDS = ['whole', 'mechanism', 'wiring', 'side', 'top', 'working'] as const;
const shotId = z.string().regex(/^[a-z]+(-[a-z]+)*$/, 'shot ids look like "whole" or "gear-train"');
const need = z.enum(['required', 'optional', 'off']);
export const evidenceSchema = z
  .object({
    code: need.default('off'),
    photos: z
      .object({
        min: z.number().int().min(0).max(5),
        max: z.number().int().min(1).max(5),
        shots: z.array(shotId).max(5).default([])
      })
      .strict()
      .refine((p) => p.min <= p.max, { message: 'photos: min is at most max' })
      .refine((p) => p.shots.length <= p.max, { message: 'photos: at most max shots' })
      .refine((p) => new Set(p.shots).size === p.shots.length, {
        message: 'photos: each shot once'
      })
      .nullable()
      .default(null),
    notes: need.default('off'),
    answer_sheet: z.enum(['optional', 'off']).default('off'),
    /** A circuit from the electronics lab (EL-9), for lessons with `lab`. */
    circuit: need.default('off'),
    /** Names of the lesson's own shots (not in SHOT_IDS), in English. */
    shot_names: z.record(shotId, z.string().min(2).max(60)).default({})
  })
  .strict()
  .refine(
    (e) =>
      e.code !== 'off' ||
      (e.photos !== null && e.photos.max > 0) ||
      e.notes !== 'off' ||
      e.answer_sheet !== 'off' ||
      e.circuit !== 'off',
    { message: 'evidence asks for at least one thing' }
  )
  .refine(
    (e) => (e.code !== 'off' ? 1 : 0) + (e.photos?.max ?? 0) + (e.circuit !== 'off' ? 1 : 0) <= 6,
    { message: 'evidence: at most 6 files (a program, photos and a circuit)', path: ['photos'] }
  )
  .refine(
    (e) =>
      (e.photos?.shots ?? []).every(
        (s) => (SHOT_IDS as readonly string[]).includes(s) || s in e.shot_names
      ),
    { message: 'a shot not in the site list needs a name in shot_names', path: ['shot_names'] }
  )
  .refine((e) => Object.keys(e.shot_names).every((s) => e.photos?.shots.includes(s)), {
    message: 'shot_names names only shots the lesson uses',
    path: ['shot_names']
  });
export type Evidence = z.infer<typeof evidenceSchema>;

const lessonId = z
  .string()
  .regex(/^(p[1-3]|j)-[a-z]+-\d{2}$/, 'id must look like p1-crank-01 (Junior: j-route-01)');

export const lessonSchema = z
  .object({
    id: lessonId,
    title: z.string().min(3).max(80),
    /** 0 Junior (Grades R–2) | 1 Build | 2 Control | 3 Integrate */
    phase: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    /** Grade R is 0 (shown as "R"). */
    grades: z.array(z.number().int().min(0).max(12)).min(1),
    mechanism: z.string().min(2),
    /** One brief historical fact, shown in a "From history" box (required; owner 2026-11-29). */
    history: historyField(),
    /**
     * Try at home (parent engagement PE-1): the one-sentence question a parent asks their child.
     * Given when, and only when, the body has a `## Try at home` section.
     */
    home_question: homeQuestion.optional(),
    /** Machines topics this lesson uses ("Parts in this robot", machines spec FR-5). */
    machines: z.array(machineId).default([]),
    /** Electronics topics this lesson uses (electronics spec EL-4): facts, not words. */
    electronics: z.array(electronicsId).default([]),
    /** Cyber topics this lesson uses (cyber spec CY-1, CY-2): facts, not words. */
    cyber: z.array(cyberId).default([]),
    /** AI Lab trainers and AI topics this lesson uses (AI Lab AI-5): facts, not words. */
    ai: z.array(z.union([aiTrainerId, aiTopicId])).default([]),
    /**
     * Learn your way level (LW-8): leave it out and the build works it out (lessons/levels.ts);
     * set it only to override the rule, reviewed like other fields.
     */
    level: z.enum(LEVELS).nullable().optional(),
    /**
     * The build ticket's journey (app pages revamp v1.1), e.g. "BOX → CAR": words, written by the
     * planning chat. Left out, the ticket shows the level's name in capitals.
     */
    journey: z.string().trim().min(3).max(24).nullable().optional(),
    /** The build ticket's gold line art (docs/design/revamp/art): a fact, not words. */
    art: z.enum(LINE_ART_NAMES).nullable().optional(),
    // What the lesson is about, for For You's interest filter (learn your way LW-13).
    interests: z.array(z.enum(INTERESTS)).default([]),
    /** A family project (LW-18): the younger and the older role, shown together. Words. */
    family: familyRoles.nullable().default(null),
    syllabus_links: z
      .array(z.object({ subject: z.string().min(2), topic: z.string().min(2) }))
      .default([]),
    duration_minutes: z.number().int().positive().max(240),
    cost_estimate_zar: z.number().nonnegative(),
    parts: z
      .array(
        z.object({
          item: z.string().min(2),
          qty: z.number().int().positive(),
          /** The catalogue part this is (content/parts/catalogue.json), for prices: a fact. */
          part: z
            .string()
            .regex(/^[a-z]+(-[a-z0-9]+)*$/)
            .optional(),
          /** A free or cheaper thing that works instead, e.g. "cereal-box card". */
          substitute: z.string().min(2).optional()
        })
      )
      .min(1),
    /** What learners will know or be able to do (M2 spec FR-1). */
    outcomes: z.array(z.string().min(5)).min(2).max(4),
    /** Vocabulary words introduced in the lesson. */
    concepts: z.array(z.string().min(2)).default([]),
    safety: z.object({
      /** True when a step needs an adult (craft knife, skewer points, hot glue). */
      adult_help: z.boolean(),
      notes: z.array(z.string().min(5)).min(1)
    }),
    /** "I can…" checks for the end of the lesson. */
    assessment: z
      .array(z.string().regex(/^I can /, 'assessment items start with "I can "'))
      .min(3)
      .max(5),
    /**
     * A before-and-after check (impact reporting §4.3): 3–5 questions done at the start (Predict)
     * and again at the end (Make), marked on the phone. Only key lessons have one.
     */
    checks: z
      .array(
        z
          .object({
            q: z.string().min(5).max(200),
            choices: z.array(z.string().min(1).max(80)).min(2).max(4),
            /** The right choice, counted from 0. */
            answer: z.number().int().min(0).max(3)
          })
          .strict()
          .refine((c) => c.answer < c.choices.length, {
            message: 'answer is the number of a choice, counted from 0',
            path: ['answer']
          })
      )
      .default([])
      .refine((c) => c.length === 0 || (c.length >= 3 && c.length <= 5), {
        message: 'a check has 3 to 5 questions'
      }),
    prerequisites: z.array(lessonId).default([]),
    next: lessonId.nullable().default(null),
    /** Template sheet names: files in content/projects/<lesson id>/templates/<name>.ts */
    templates: z
      .array(z.string().regex(/^[a-z0-9-]+$/, 'template names are file names without .ts'))
      .default([]),
    /** Phase 2+: a starter program in content/lessons/<id>/programs/<name>.rfa.json (M3 FR-10). */
    starter_program: z
      .string()
      .regex(/^[a-z0-9-]+$/, 'starter program names are file names without .rfa.json')
      .nullable()
      .default(null),
    /** Phase 2+: the robot world the starter program opens in (M4 FR-8): content/worlds/<id>.json. */
    world: z
      .string()
      .regex(/^[a-z]+(-[a-z]+)*$/, 'world ids are file names in content/worlds without .json')
      .nullable()
      .default(null),
    /** A starting circuit for the electronics lab on the page (EL-1): content/circuits/<id>.json. */
    lab: z
      .string()
      .regex(
        /^[a-z0-9]+(-[a-z0-9]+)*$/,
        'circuit ids are file names in content/circuits without .json'
      )
      .nullable()
      .default(null),
    /** Locks the lab to one view (EL-16), e.g. `board` for a lesson about the breadboard. */
    lab_view: z.enum(['breakout', 'board', 'diagram']).nullable().default(null),
    /**
     * How much of the lab shows (guides GD-7): 1 one view and a few parts, 2 all views, the
     * library and micro:bit, 3 serial window and snapshots, 4 everything. Null: everything.
     */
    lab_stage: z.number().int().min(1).max(4).nullable().default(null),
    /**
     * The controllers the lesson works with (electronics lab EL-35, ADR-0030): ids in
     * content/controllers. The micro:bit V2 unless the lesson says otherwise.
     */
    controllers: z
      .array(
        z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'a controller is a content/controllers id')
      )
      .min(1)
      .default(['microbit-v2']),
    /**
     * Drive it with code (machines TI-16): the Machines topic whose Try it machine the starter
     * program's motor turns beside the on-screen micro:bit in the code editor.
     */
    machine_drive: z
      .string()
      .regex(/^[a-z]+(-[a-z]+)*$/, 'machine_drive is a Machines topic id')
      .nullable()
      .default(null),
    /**
     * The CAPS Coding and Robotics codes the lesson covers (content/caps); required on Junior
     * lessons. Read with its grades in the build's CAPS report (apps/web/src/caps/report.ts).
     */
    caps: z.array(z.string().regex(CAPS_CODE, CAPS_CODE_HINT)).default([]),
    /** `ai` when the back office saved codes an AI suggested (caps-reference spec §4, CR-5). */
    caps_suggested_by: z.enum(['ai']).nullable().default(null),
    /** Junior: the missions the lesson opens, in content/junior (spec junior.md §9 step 8). */
    junior_missions: z
      .array(z.string().regex(/^[a-z]+(-[a-z]+)*$/, 'mission ids are file names in content/junior'))
      .default([]),
    /**
     * Junior: the picture check (impact reporting IR-5b, §4.3): 3–5 missions in content/junior the
     * teacher runs with the class before the lesson and again after it. Not the lesson's own
     * missions, so the check shows what children can do with what they learnt.
     */
    junior_check: z
      .array(z.string().regex(/^[a-z]+(-[a-z]+)*$/, 'mission ids are file names in content/junior'))
      .default([]),
    /**
     * The Python pathway (python-pathway spec PY-1): enrichment beyond CAPS, in four stages that
     * set the editor's mode (PY-2): 1 Read (blocks with Python beside them), 2 Edit (Python, the
     * blocks kept as a picture), 3 Write and 4 Build (Python only).
     */
    track: z.enum(['blocks', 'python']).default('blocks'),
    stage: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
      .nullable()
      .default(null),
    /**
     * Checks the learner's program must pass on the on-screen micro:bit (python-pathway PY-5),
     * ticked in the editor: it runs without an error, the robot finishes the world's challenge,
     * or the display shows a number from min to max.
     */
    program_checks: z
      .array(
        z.discriminatedUnion('check', [
          z.object({ check: z.literal('runs') }).strict(),
          z.object({ check: z.literal('goal') }).strict(),
          z
            .object({
              check: z.literal('number'),
              min: z.number().int().min(0).max(9),
              max: z.number().int().min(0).max(9)
            })
            .strict()
            .refine((c) => c.min <= c.max, 'min is not more than max')
        ])
      )
      .max(5)
      .default([]),
    /** What a learner needs: every Phase 2 lesson also works on the on-screen micro:bit. */
    hardware: z.enum(['none', 'microbit', 'microbit-motor']).default('none'),
    /** What learners hand in (submissions spec §3): optional; no Submit without it. */
    evidence: evidenceSchema.nullable().default(null),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable(),
    /** Who built the robot by following only the printed lesson (M2 spec §8). */
    build_tested_by: z.string().min(2).nullable().default(null)
  })
  .refine((l) => l.status !== 'published' || l.reviewed_by !== null, {
    message: 'A published lesson needs reviewed_by (a person must review it first)',
    path: ['reviewed_by']
  })
  .refine((l) => l.status !== 'published' || l.build_tested_by !== null, {
    message: 'A published lesson needs build_tested_by (someone must build it from the lesson)',
    path: ['build_tested_by']
  })
  .refine((l) => (l.phase === JUNIOR_PHASE) === l.id.startsWith('j-'), {
    message: 'Junior lessons (phase 0) have ids starting "j-", and only they do',
    path: ['id']
  })
  .refine((l) => l.phase === JUNIOR_PHASE || !l.grades.includes(0), {
    message: 'Grade R (0) is only for Junior lessons (phase 0)',
    path: ['grades']
  })
  .refine((l) => l.phase !== JUNIOR_PHASE || l.grades.every((g) => g <= 2), {
    message: 'Junior lessons are for Grades R to 2 (0, 1, 2)',
    path: ['grades']
  })
  .refine((l) => l.phase !== JUNIOR_PHASE || l.caps.length > 0, {
    message: 'Junior lessons list the CAPS codes they cover in caps',
    path: ['caps']
  })
  .refine((l) => (l.phase === JUNIOR_PHASE) === l.junior_missions.length > 0, {
    message: 'Junior lessons name at least one mission in junior_missions, and only they do',
    path: ['junior_missions']
  })
  .refine((l) => l.phase === JUNIOR_PHASE || l.junior_check.length === 0, {
    message: 'Only Junior lessons have a junior_check',
    path: ['junior_check']
  })
  .refine(
    (l) =>
      l.junior_check.length === 0 ||
      (l.junior_check.length >= 3 &&
        l.junior_check.length <= 5 &&
        new Set(l.junior_check).size === l.junior_check.length),
    { message: 'A junior_check has 3 to 5 different missions', path: ['junior_check'] }
  )
  .refine((l) => l.lab_stage === null || l.lab !== null, {
    message: 'lab_stage needs a lab (it sets how much of the lab shows)',
    path: ['lab_stage']
  })
  .refine((l) => l.lab_view === null || l.lab !== null, {
    message: 'lab_view needs a lab (it locks the lab to one view)',
    path: ['lab_view']
  })
  .refine((l) => !l.evidence || l.evidence.circuit === 'off' || l.lab !== null, {
    message: 'evidence.circuit needs a lab (the circuit is handed in from it)',
    path: ['evidence']
  })
  .refine((l) => !l.evidence || l.evidence.code === 'off' || l.starter_program !== null, {
    message: 'A lesson asking for code to be handed in needs a starter_program to open',
    path: ['evidence']
  })
  .refine((l) => l.phase !== JUNIOR_PHASE || !l.evidence || l.evidence.notes === 'off', {
    message: 'Junior lessons have no notes to type (the teacher observes instead)',
    path: ['evidence']
  })
  .refine((l) => !l.junior_check.some((id) => l.junior_missions.includes(id)), {
    message: 'A junior_check uses missions other than the lesson’s own junior_missions',
    path: ['junior_check']
  })
  .refine((l) => (l.track === 'python') === (l.stage !== null), {
    message: 'Python pathway lessons (track: python) have a stage 1 to 4, and only they do',
    path: ['stage']
  })
  .refine((l) => l.track !== 'python' || (l.phase >= 2 && l.starter_program !== null), {
    message: 'Python pathway lessons are phase 2 or 3 and open a starter_program',
    path: ['track']
  })
  .refine((l) => l.program_checks.length === 0 || l.starter_program !== null, {
    message: 'program_checks need a starter_program (the editor shows them with it)',
    path: ['program_checks']
  })
  .refine((l) => !l.program_checks.some((c) => c.check === 'goal') || l.world !== null, {
    message: 'A goal check needs the lesson’s world',
    path: ['program_checks']
  })
  .refine((l) => l.next !== l.id && !l.prerequisites.includes(l.id), {
    message: 'A lesson cannot link to itself',
    path: ['next']
  });

export type Lesson = z.infer<typeof lessonSchema>;

/**
 * A lesson translation, content/lessons/<id>/index.<lang>.md (more content spec §2.7): only the
 * translated words, in the same order as the English lesson, plus its own review status. Facts
 * (grades, cost, quantities, templates, programs, adult help) always come from the English lesson.
 */
export const translationSchema = z
  .object({
    title: z.string().min(3).max(100),
    outcomes: z.array(z.string().min(3)).default([]),
    concepts: z.array(z.string().min(2)).default([]),
    parts: z
      .array(z.object({ item: z.string().min(2), substitute: z.string().min(2).optional() }))
      .default([]),
    safety_notes: z.array(z.string().min(3)).default([]),
    assessment: z.array(z.string().min(3)).default([]),
    /** The check's questions and choices (§4.3), in the English order; answers stay in English. */
    checks: z
      .array(
        z
          .object({ q: z.string().min(3), choices: z.array(z.string().min(1)).min(2).max(4) })
          .strict()
      )
      .default([]),
    history: historyField(),
    /** The Try at home question (PE-1) in this language, when the English lesson has one. */
    home_question: homeQuestion.optional(),
    /** The family roles (LW-18) in this language: the same number of jobs as the English. */
    family: familyRoles.optional(),
    /**
     * The lesson's template sheets in this language (translate-templates spec §2.1): by sheet
     * name, its title and each part's name and notes, in the same order as the sheet.
     */
    templates: z
      .record(
        z.string().regex(/^[a-z0-9-]+$/),
        z
          .object({
            title: z.string().min(2).optional(),
            parts: z
              .array(
                z
                  .object({
                    name: z.string().min(1).optional(),
                    notes: z.array(z.string().min(2)).optional()
                  })
                  .strict()
              )
              .default([])
          })
          .strict()
      )
      .default({}),
    /** The lesson's own shot names (evidence.shot_names) in this language (submissions §3.2). */
    shot_names: z
      .record(z.string().regex(/^[a-z]+(-[a-z]+)*$/), z.string().min(2).max(80))
      .default({}),
    /** The starter program's name in this language (spec §2.6), shown in My programs. */
    program_name: z.string().min(2).max(60).optional(),
    /** Which English text this translates: `npm run translation-hash -- <lesson id>`. */
    translated_from: z.string().regex(/^[0-9a-f]{16}$/, 'translated_from is 16 hex characters'),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict()
  .refine((t) => t.status !== 'published' || t.reviewed_by !== null, {
    message: 'A published translation needs reviewed_by (a reviewer who reads the language)',
    path: ['reviewed_by']
  });

export type Translation = z.infer<typeof translationSchema>;

/**
 * Returns problems with the lesson body: the five PRIMM steps (Junior: Predict, Run, Try, Make)
 * must be `##` headings, in order, and no other phase's steps may appear.
 */
export function checkPrimm(body: string, phase = 1): string[] {
  const steps = stepsFor(phase);
  const all = new Set<string>([...PRIMM_STEPS, ...JUNIOR_STEPS]);
  const headings = [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => (m[1] ?? '').trim());
  const found = headings.filter((h) => all.has(h));
  const problems: string[] = [];
  for (const step of steps) {
    if (!found.includes(step)) problems.push(`Missing "## ${step}" heading`);
  }
  for (const h of found) {
    if (!steps.includes(h)) problems.push(`"## ${h}" isn't a step of this lesson's phase`);
  }
  if (problems.length === 0 && found.join() !== steps.join()) {
    problems.push(`Lesson steps must be in order: ${steps.join(', ')}`);
  }
  return problems;
}

/**
 * Problems with the Try at home section (parent engagement PE-1): at most one, after the lesson's
 * steps (before Teacher notes or at the end), and a `home_question` when, and only when, there is
 * one.
 */
export function checkHome(body: string, phase: number, homeQuestion?: string): string[] {
  const headings = [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => (m[1] ?? '').trim());
  const at = headings.indexOf(HOME_STEP);
  const problems: string[] = [];
  if (headings.filter((h) => h === HOME_STEP).length > 1)
    problems.push(`Only one "## ${HOME_STEP}" section`);
  if (at >= 0 && !homeQuestion)
    problems.push(`"## ${HOME_STEP}" needs a home_question for parents to ask`);
  if (at < 0 && homeQuestion) problems.push(`home_question needs a "## ${HOME_STEP}" section`);
  const last = stepsFor(phase).at(-1) ?? '';
  if (at >= 0 && at < headings.lastIndexOf(last))
    problems.push(`"## ${HOME_STEP}" comes after "## ${last}"`);
  return problems;
}

/** "R" for Grade R (0), else the number: [0, 1] → "R–1". */
export const gradesText = (grades: readonly number[]): string =>
  grades.map((g) => (g === 0 ? 'R' : String(g))).join('–');

/** Drafts and lessons in review appear only when SHOW_DRAFTS is not "false" (production sets it to "false"). */
export function isVisible(lesson: Pick<Lesson, 'status'>, showDrafts: boolean): boolean {
  return lesson.status === 'published' || showDrafts;
}

/** Returns problems with links between lessons: every prerequisite and next lesson must exist. */
export function checkLinks(
  lesson: Pick<Lesson, 'prerequisites' | 'next'>,
  existing: ReadonlySet<string>
): string[] {
  const linked = [...lesson.prerequisites, ...(lesson.next ? [lesson.next] : [])];
  return linked
    .filter((id) => !existing.has(id))
    .map((id) => `links to "${id}", which doesn't exist`);
}
