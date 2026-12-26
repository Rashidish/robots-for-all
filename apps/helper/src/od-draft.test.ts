// AI drafts of adapted open designs (open designs OD-14, acceptance 6).
import { describe, expect, it } from 'vitest';
import type { Env } from './handler.ts';
import type { JudgeProvider } from './judge.ts';
import { type OdRequest, odDraftText, runOpenDesignDrafts } from './od-draft.ts';

const REQUEST: OdRequest = {
  id: '66666666-6666-4666-8666-666666666666',
  title: 'Cardboard arm',
  about: 'An arm that lifts with two large servos on an Arduino. Contact maker@example.org',
  phase: 2,
  grades: [5, 6]
};

const ANSWER = {
  title: 'Lifting arm',
  mechanism: 'Lever',
  history: 'Cranes with long arms lifted stone blocks in ancient Greece over 2,500 years ago.',
  outcomes: ['Explain how a lever arm lifts a load', 'Program a servo to lift and lower'],
  concepts: ['lever', 'servo'],
  parts: [{ item: 'cardboard A4', qty: 2, substitute: 'cereal-box card' }],
  adult_help: true,
  safety_notes: ['An adult cuts the cardboard with the craft knife.'],
  assessment: [
    'I can explain how the arm lifts.',
    'I can program the servo to lift a cup.',
    'I can change the arm to lift higher.'
  ],
  predict: 'What will the arm do when the servo turns?',
  run: 'Build the arm and run the program.',
  investigate: 'How far does the arm move for each step?',
  modify: 'Make the arm longer. What changes?',
  make: 'Design an arm that drops a ball into a cup.',
  teacher_notes: 'We used one small servo and a micro:bit instead of the original board.'
};

/** A pretend database and AI: take gives back what the switch allows. */
function world(opts: { take?: OdRequest[]; answers?: string[] } = {}) {
  const calls: string[] = [];
  const asked: { system: string; text: string }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL) => {
    const fn = String(input).split('/rpc/')[1] ?? '';
    calls.push(fn);
    const body =
      fn === 'helper_config'
        ? { enabled: true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'od_draft_take'
            ? (opts.take ?? [])
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ system: ask.system, text: ask.text });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 900, cacheRead: 0, cacheWrite: 0, output: 1500 }
      };
    }
  };
  const env: Env = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service'
  };
  return { calls, asked, env, deps: { fetch: fetcher, now: () => 0, judge } };
}

describe('open design drafts in the helper (OD-14)', () => {
  it('makes no AI call while open_designs_ai is off: the database gives nothing (acceptance 6)', async () => {
    const off = world({ take: [] });
    expect(await runOpenDesignDrafts(off.env, off.deps)).toEqual({
      done: 0,
      failed: 0,
      skipped: null
    });
    expect(off.asked).toEqual([]);
    expect(off.calls).toEqual(['helper_config', 'helper_month_status', 'od_draft_take']);
  });

  it('sends the title and description without personal data, and asks to our rules', () => {
    const text = odDraftText(REQUEST);
    expect(text).toContain('Original design: Cardboard arm');
    expect(text).toContain('Grades: 5, 6');
    expect(text).not.toContain('maker@example.org');
  });

  it('asks, checks and records the draft with the request’s phase and grades', async () => {
    const w = world({ take: [REQUEST], answers: [JSON.stringify(ANSWER)] });
    expect(await runOpenDesignDrafts(w.env, w.deps)).toEqual({
      done: 1,
      failed: 0,
      skipped: null
    });
    expect(w.asked[0]?.system).toContain('never an Arduino');
    expect(w.calls).toEqual([
      'helper_config',
      'helper_month_status',
      'od_draft_take',
      'helper_record',
      'od_draft_record'
    ]);
  });

  it('never keeps an unsafe draft', async () => {
    const w = world({
      take: [REQUEST],
      answers: [JSON.stringify({ ...ANSWER, run: 'Plug the motor into the mains socket.' })]
    });
    expect((await runOpenDesignDrafts(w.env, w.deps)).failed).toBe(1);
  });
});
