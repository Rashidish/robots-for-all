// AI-suggested CAPS codes for lessons (caps-reference spec §4, CR-5). Every few minutes, with the
// project library's judge, the helper service takes waiting requests from the back office and asks
// the AI to pick codes for a lesson, only from the codes offered for its grades, each with a
// one-line reason. The database drops anything outside the offered list, and a person ticks the
// codes to keep. Only the lesson's own words are sent (lessons hold no learner data), stripped of
// anything that looks like personal data all the same.
import foundation from '../../../content/caps/foundation.json';
import intermediate from '../../../content/caps/intermediate.json';
import senior from '../../../content/caps/senior.json';
import { type Deps, type Env, rpc } from './handler.ts';
import type { JudgeProvider } from './judge.ts';
import { ALLOWED, costCents } from './providers/models.ts';
import { strip } from './strip.ts';

export const CAPS_MODEL = 'claude-haiku-5-5';
export const CAPS_PER_JOB = 5;

export const CAPS_PROMPT = `You help editors of Robots For All, a free STEM and robotics learning site in South Africa, tag lessons with CAPS Coding and Robotics codes (the national school curriculum).

You are given the codes allowed for the lesson's grades, each with a short summary, and the lesson's words. Pick the codes the lesson really teaches or practises: usually two to five. For each, give a reason of one sentence that names what learners do in the lesson, like "covers R.5: learners build a robot model from a design".

Only use codes from the allowed list, written exactly as given. Leave out a code when the lesson only touches it in passing. If none fit, return an empty list.`;

export const CAPS_SCHEMA = {
  type: 'object',
  properties: {
    codes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { code: { type: 'string' }, reason: { type: 'string' } },
        required: ['code', 'reason'],
        additionalProperties: false
      }
    }
  },
  required: ['codes'],
  additionalProperties: false
} as const;

interface Entry {
  code: string;
  summary: string;
  grades: number[];
  by_grade?: Record<string, string>;
}
interface Phase {
  grades: number[];
  codes: Entry[];
}
const PHASES = [foundation, intermediate, senior] as Phase[];

/** Each offered code with what it covers in the lesson's grades (per-grade words where CAPS has them). */
export function codeLines(offered: readonly string[], grades: readonly number[]): string[] {
  return offered.flatMap((code) => {
    for (const phase of PHASES) {
      const entry = phase.codes.find((c) => c.code === code);
      const mine = grades.filter((g) => phase.grades.includes(g) && entry?.grades.includes(g));
      if (!entry || !mine.length) continue;
      const parts = entry.by_grade
        ? mine.map((g) => `Grade ${String(g)}: ${entry.by_grade?.[String(g)] ?? entry.summary}`)
        : [entry.summary];
      return [`- ${code}: ${parts.join('; ')}`];
    }
    return [];
  });
}

export interface CapsRequest {
  id: string;
  grades: number[];
  words: string;
  offered: string[];
}

/** What the AI is asked about one lesson. */
export function capsText(req: CapsRequest): string {
  const grades = req.grades.map((g) => (g === 0 ? 'R' : String(g))).join(', ');
  return [
    `Lesson grades: ${grades}`,
    '',
    'Allowed codes:',
    ...codeLines(req.offered, req.grades),
    '',
    'The lesson:',
    strip(req.words)
  ].join('\n');
}

/** The answer's codes, or null when it isn't the expected JSON. */
export function parseCodes(json: string): { code: string; reason: string }[] | null {
  try {
    const v = JSON.parse(json) as { codes?: unknown };
    if (!Array.isArray(v.codes)) return null;
    return v.codes.flatMap((c: unknown) => {
      const o = c as { code?: unknown; reason?: unknown };
      return typeof o.code === 'string' && typeof o.reason === 'string'
        ? [{ code: o.code, reason: o.reason }]
        : [];
    });
  } catch {
    return null;
  }
}

export interface CapsReport {
  done: number;
  failed: number;
  skipped: string | null;
}

/** One pass: take waiting requests, ask, record (the database keeps only offered codes). */
export async function runCapsSuggest(
  env: Env,
  deps: Deps & { judge?: JudgeProvider }
): Promise<CapsReport> {
  const report: CapsReport = { done: 0, failed: 0, skipped: null };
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

  const requests =
    (await rpc<CapsRequest[]>(env, deps, 'caps_suggest_take', { p_limit: CAPS_PER_JOB })) ?? [];
  for (const req of requests) {
    let codes: { code: string; reason: string }[] | null;
    try {
      const answer = await provider.judge({
        model: CAPS_MODEL,
        system: CAPS_PROMPT,
        images: [],
        text: capsText(req)
      });
      const cents = ALLOWED[CAPS_MODEL]
        ? costCents(CAPS_MODEL, answer.usage, Number(env.ZAR_PER_USD ?? '18'))
        : 0;
      await rpc(env, deps, 'helper_record', {
        p_subject: null,
        p_audience: 'faq',
        p_refused: answer.refused,
        p_blocked: false,
        p_cost_cents: cents
      });
      codes = answer.refused ? null : parseCodes(answer.json);
    } catch {
      codes = null;
    }
    await rpc(env, deps, 'caps_suggest_record', {
      p_id: req.id,
      p_codes: codes,
      p_model: CAPS_MODEL
    });
    if (codes) report.done += 1;
    else report.failed += 1;
  }
  return report;
}
