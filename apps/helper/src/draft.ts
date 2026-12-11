// AI drafts of foundations' own lessons (foundations spec FO-26 to FO-28). Every few minutes, with
// the project library's judge, the helper service takes waiting outlines (phase, grades, topic,
// parts, time) and asks the AI for a draft in our lesson format. The facts (phase, grades, time)
// come from the outline, never from the AI. The draft must pass the same word checks as every
// foundation lesson (the lesson store's FO-16 checks); one that doesn't is recorded as unsafe and
// never shown. The outline is stripped of anything that looks like personal data before the call,
// and only counts and cost are logged. The database refuses outlines once the foundation's
// `ai_drafting` switch is off.
import { wordProblems } from '../../lessonstore/src/safety.ts';
import { type Deps, type Env, rpc } from './handler.ts';
import type { JudgeProvider } from './judge.ts';
import { ALLOWED, costCents } from './providers/models.ts';
import { strip } from './strip.ts';

export const DRAFT_MODEL = 'claude-haiku-5-5';
export const DRAFTS_PER_JOB = 3;

export const DRAFT_PROMPT = `You draft lessons for a foundation that teaches robotics with Robots For All, a free STEM and robotics learning site in South Africa. Learners build one-motor robots from cardboard, straws, skewers and bottle caps, and later control them with a micro:bit.

You are given an outline: the lesson's phase, grades, topic, the parts the foundation has, and how long it runs. Write one lesson for those grades, in plain English a learner of that age reads easily, using cheap or free household things.

The lesson follows PRIMM, one short section each:
- predict: learners guess what will happen before they try it.
- run: learners build or run it and see what happens.
- investigate: questions that make learners look closely at how it works.
- modify: one change learners make and test.
- make: learners make something new of their own with what they learned.
teacher_notes gives the teacher tips on running the lesson.

Safety comes first. Only batteries (AA or AAA, never more than 6 volts in total); never mains electricity, never coin or button cells, never lithium batteries opened or charged by learners. Anything sharp or hot (craft knife, skewer points, hot glue) is done by an adult: then set adult_help to true and say so in the safety notes. Give at least one safety note.

Write outcomes (two to four), assessment items (three to five, each starting "I can "), and one brief, true fact from history linked to the topic, at most 25 words. Don't use links, people's names or brand names. Write the sections in Markdown without headings.`;

const STEP_KEYS = ['predict', 'run', 'investigate', 'modify', 'make'] as const;

export const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    mechanism: { type: 'string' },
    history: { type: 'string' },
    outcomes: { type: 'array', items: { type: 'string' } },
    concepts: { type: 'array', items: { type: 'string' } },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          qty: { type: 'integer' },
          substitute: { type: 'string' }
        },
        required: ['item', 'qty', 'substitute'],
        additionalProperties: false
      }
    },
    adult_help: { type: 'boolean' },
    safety_notes: { type: 'array', items: { type: 'string' } },
    assessment: { type: 'array', items: { type: 'string' } },
    ...Object.fromEntries(STEP_KEYS.map((k) => [k, { type: 'string' }])),
    teacher_notes: { type: 'string' }
  },
  required: [
    'title',
    'mechanism',
    'history',
    'outcomes',
    'concepts',
    'parts',
    'adult_help',
    'safety_notes',
    'assessment',
    ...STEP_KEYS,
    'teacher_notes'
  ],
  additionalProperties: false
} as const;

export interface Outline {
  id: string;
  phase: number;
  grades: number[];
  topic: string;
  parts: string;
  minutes: number;
}

const PHASES = ['', 'Build (one-motor mechanisms)', 'Control (micro:bit)', 'Integrate'];

/** What the AI is asked: the outline only, stripped of anything that looks like personal data. */
export function draftText(o: Outline): string {
  return [
    `Phase: ${PHASES[o.phase] ?? 'Build'}`,
    `Grades: ${o.grades.join(', ')}`,
    `Time: ${String(o.minutes)} minutes`,
    `Topic: ${strip(o.topic)}`,
    `Parts the foundation has: ${strip(o.parts) || 'cardboard, straws, skewers, tape, one motor'}`
  ].join('\n');
}

export interface Draft {
  front: Record<string, unknown>;
  body: string;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const strs = (v: unknown, max: number) =>
  Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, max) : [];

/**
 * The answer as our lesson format ({front, body}), or null when it isn't the expected JSON. The
 * phase, grades and time come from the outline; the price is left for the editor (0).
 */
export function draftFrom(json: string, o: Outline): Draft | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null || !str(v['title'])) return null;
  const parts = Array.isArray(v['parts'])
    ? (v['parts'] as Record<string, unknown>[]).slice(0, 20).flatMap((p) => {
        const item = str(p['item']);
        if (!item) return [];
        const qty = Number.isInteger(p['qty']) && Number(p['qty']) > 0 ? Number(p['qty']) : 1;
        const substitute = str(p['substitute']);
        return [substitute ? { item, qty, substitute } : { item, qty }];
      })
    : [];
  const front = {
    title: str(v['title']).slice(0, 120),
    phase: o.phase,
    grades: o.grades,
    mechanism: str(v['mechanism']).toLowerCase().slice(0, 40),
    history: str(v['history']),
    duration_minutes: o.minutes,
    cost_estimate_zar: 0,
    parts,
    outcomes: strs(v['outcomes'], 4),
    concepts: strs(v['concepts'], 10),
    safety: { adult_help: v['adult_help'] === true, notes: strs(v['safety_notes'], 6) },
    assessment: strs(v['assessment'], 5),
    caps: [],
    machines: [],
    electronics: [],
    prerequisites: [],
    next: null
  };
  const steps = ['Predict', 'Run', 'Investigate', 'Modify', 'Make'];
  const sections = STEP_KEYS.map((k, i) => `## ${steps[i] ?? k}\n\n${str(v[k])}\n`);
  const notes = str(v['teacher_notes']);
  const body = [...sections, ...(notes ? [`## Teacher notes\n\n${notes}\n`] : [])].join('\n');
  return { front, body };
}

/** Every word of a draft, for the safety check. */
export function draftWords(d: Draft): string[] {
  const f = d.front;
  const parts = (f['parts'] as { item: string; substitute?: string }[]).flatMap((p) => [
    p.item,
    p.substitute ?? ''
  ]);
  const safety = f['safety'] as { notes: string[] };
  return [
    String(f['title']),
    String(f['history']),
    ...(f['outcomes'] as string[]),
    ...(f['assessment'] as string[]),
    ...parts,
    ...safety.notes,
    d.body
  ];
}

export interface DraftReport {
  done: number;
  failed: number;
  skipped: string | null;
}

/** One pass: take waiting outlines, ask, check, record with the cost. */
export async function runFoundationDrafts(
  env: Env,
  deps: Deps & { judge?: JudgeProvider }
): Promise<DraftReport> {
  const report: DraftReport = { done: 0, failed: 0, skipped: null };
  const config = await rpc<{ enabled: boolean }>(env, deps, 'helper_config', {});
  if (!config?.enabled) return { ...report, skipped: 'off' };
  const status = (
    await rpc<{ spend_cents: number; month_budget_cents: number }[]>(
      env,
      deps,
      'helper_month_status',
      {}
    )
  )?.[0];
  if (!status || status.spend_cents >= status.month_budget_cents)
    return { ...report, skipped: 'budget' };
  const provider = deps.judge;
  if (!provider) return { ...report, skipped: 'provider' };

  const outlines =
    (await rpc<Outline[]>(env, deps, 'foundation_draft_take', { p_limit: DRAFTS_PER_JOB })) ?? [];
  for (const o of outlines) {
    let draft: Draft | null;
    let failure: 'refused' | 'unsafe' | 'error' | null;
    let cents = 0;
    try {
      const answer = await provider.judge({
        model: DRAFT_MODEL,
        system: DRAFT_PROMPT,
        images: [],
        text: draftText(o)
      });
      cents = ALLOWED[DRAFT_MODEL]
        ? costCents(DRAFT_MODEL, answer.usage, Number(env.ZAR_PER_USD ?? '18'))
        : 0;
      draft = answer.refused ? null : draftFrom(answer.json, o);
      failure = answer.refused ? 'refused' : draft ? null : 'error';
      if (draft) {
        const safety = draft.front['safety'] as { adult_help: boolean };
        if (wordProblems(draftWords(draft), safety.adult_help).length) {
          draft = null;
          failure = 'unsafe';
        }
      }
      await rpc(env, deps, 'helper_record', {
        p_subject: null,
        p_audience: 'faq',
        p_refused: answer.refused,
        p_blocked: failure === 'unsafe',
        p_cost_cents: cents
      });
    } catch {
      draft = null;
      failure = 'error';
    }
    await rpc(env, deps, 'foundation_draft_record', {
      p_id: o.id,
      p_draft: draft,
      p_failure: failure,
      p_cost_cents: cents,
      p_model: DRAFT_MODEL
    });
    if (draft) report.done += 1;
    else report.failed += 1;
  }
  return report;
}
