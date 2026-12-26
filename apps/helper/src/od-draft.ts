// AI drafts of adapted open designs (open designs spec OD-14, acceptance 6). Every five minutes,
// with the other jobs, the helper takes waiting requests (migration 0488): the original design's
// title and a person's description of it, the phase and grades. It asks for a draft in our lesson
// format, rebuilt to our rules (our boards, battery only, small servos, cardboard on our A4
// templates). The phase, grades and time come from the request, never from the AI. The draft
// passes the same word checks as foundation drafts; one that doesn't is recorded as unsafe and
// never shown. The words are stripped of anything that looks like personal data before the call,
// and the maker's name and the link are never sent. While the legal switch open_designs_ai is off
// the database gives nothing back, so no AI call is made.
import { wordProblems } from '../../lessonstore/src/safety.ts';
import { DRAFT_MODEL, type Draft, draftFrom, draftWords } from './draft.ts';
import { type Deps, type Env, rpc } from './handler.ts';
import type { JudgeProvider } from './judge.ts';
import { ALLOWED, costCents } from './providers/models.ts';
import { strip } from './strip.ts';

export const OD_DRAFTS_PER_JOB = 2;

export const OD_DRAFT_PROMPT = `You adapt an outside cardboard robot design into a lesson for Robots For All, a free STEM and robotics learning site in South Africa. The original is shared under an open licence; the lesson credits it separately, so don't name the maker or link to it.

You are given the original's title, a description of it, the lesson's phase and the grades. Rebuild it to our rules, in plain English a learner of that age reads easily:
- Cardboard, straws, skewers, bottle caps and other cheap or free household things, cut from a printed A4 sheet.
- Phase 1 has one small motor or a hand crank and no board. Phases 2 and 3 use a micro:bit: never an Arduino or another board. Programs use simple robot commands such as drive forward, turn, stop and move the servo.
- Only small hobby servos (like an SG90) and small motors; never large servos.
- Safety comes first. Only batteries (AA or AAA, never more than 6 volts in total); never mains electricity, never coin or button cells, never 9 volt batteries, never lithium batteries opened or charged by learners. Anything sharp or hot (craft knife, skewer points, hot glue) is done by an adult: then set adult_help to true and say so in the safety notes. Give at least one safety note.

The lesson follows PRIMM, one short section each:
- predict: learners guess what will happen before they try it.
- run: learners build or run it and see what happens.
- investigate: questions that make learners look closely at how it works.
- modify: one change learners make and test.
- make: learners make something new of their own with what they learned.
teacher_notes gives the teacher tips on running the lesson, including what was changed from the original to fit these rules.

Write outcomes (two to four), assessment items (three to five, each starting "I can "), and one brief, true fact from history linked to the topic, at most 25 words. Don't use links, people's names or brand names (say "brick-system compatible", never a brand). Write the sections in Markdown without headings.`;

export interface OdRequest {
  id: string;
  title: string;
  about: string;
  phase: number;
  grades: number[];
}

const PHASES = ['', 'Build (one-motor mechanisms)', 'Control (micro:bit)', 'Integrate'];

/** What the AI is asked: the title and description only, stripped of personal data. */
export function odDraftText(r: OdRequest): string {
  return [
    `Original design: ${strip(r.title)}`,
    `What it is: ${strip(r.about)}`,
    `Phase: ${PHASES[r.phase] ?? 'Build'}`,
    `Grades: ${r.grades.join(', ')}`,
    'Time: 60 minutes'
  ].join('\n');
}

export interface OdDraftReport {
  done: number;
  failed: number;
  skipped: string | null;
}

/** One pass: take waiting requests, ask, check, record with the cost. */
export async function runOpenDesignDrafts(
  env: Env,
  deps: Deps & { judge?: JudgeProvider }
): Promise<OdDraftReport> {
  const report: OdDraftReport = { done: 0, failed: 0, skipped: null };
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

  // Nothing comes back while open_designs_ai is off (the database checks it).
  const requests =
    (await rpc<OdRequest[]>(env, deps, 'od_draft_take', { p_limit: OD_DRAFTS_PER_JOB })) ?? [];
  for (const r of requests) {
    let draft: Draft | null;
    let failure: 'refused' | 'unsafe' | 'error' | null;
    let cents = 0;
    try {
      const answer = await provider.judge({
        model: DRAFT_MODEL,
        system: OD_DRAFT_PROMPT,
        images: [],
        text: odDraftText(r)
      });
      cents = ALLOWED[DRAFT_MODEL]
        ? costCents(DRAFT_MODEL, answer.usage, Number(env.ZAR_PER_USD ?? '18'))
        : 0;
      draft = answer.refused
        ? null
        : draftFrom(answer.json, { ...r, topic: r.title, parts: '', minutes: 60 });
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
    await rpc(env, deps, 'od_draft_record', {
      p_id: r.id,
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
