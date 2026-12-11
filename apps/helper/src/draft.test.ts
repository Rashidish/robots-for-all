// AI drafts of foundations' own lessons (foundations FO-26 to FO-28).
import { describe, expect, it } from 'vitest';
import { checkLesson } from '../../lessonstore/src/check.ts';
import { draftFrom, draftText, runFoundationDrafts, type Outline } from './draft.ts';
import type { Env } from './handler.ts';
import type { JudgeProvider } from './judge.ts';

const OUTLINE: Outline = {
  id: '55555555-5555-4555-8555-555555555555',
  phase: 1,
  grades: [4, 5],
  topic: 'A crank that lifts a bucket. Ask thandi@example.org',
  parts: '2 x straw, 1 x motor',
  minutes: 45
};

const ANSWER = {
  title: 'Bucket-lifting crank',
  mechanism: 'Crank',
  history: 'Wells used a hand crank called a windlass to lift water for thousands of years.',
  outcomes: ['Explain how a crank turns an axle', 'Build a crank that lifts a load'],
  concepts: ['crank', 'axle', 'load'],
  parts: [
    { item: 'straw', qty: 2, substitute: '' },
    { item: 'cardboard A4', qty: 1, substitute: 'cereal-box card' }
  ],
  adult_help: true,
  safety_notes: ['An adult cuts the cardboard and makes holes with the skewer.'],
  assessment: [
    'I can explain what a crank does.',
    'I can build a crank that lifts a cup.',
    'I can change my crank to lift faster.'
  ],
  predict: 'What will happen to the cup when you turn the handle?',
  run: 'Turn the handle and watch the string wind around the axle.',
  investigate: 'How many turns lift the cup to the top?',
  modify: 'Make the axle thicker with tape. Does the cup rise faster?',
  make: 'Design a crank that lifts a toy onto a shelf.',
  teacher_notes: 'Pre-punch the holes before the lesson.'
};

function world(opts: { answers?: string[]; refused?: boolean; enabled?: boolean } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { system: string; text: string }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const fn = String(input).split('/rpc/')[1] ?? '';
    const args = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ fn, args });
    const body =
      fn === 'helper_config'
        ? { enabled: opts.enabled ?? true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'foundation_draft_take'
            ? [OUTLINE]
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ system: ask.system, text: ask.text });
      return {
        json: answers.shift() ?? '',
        refused: opts.refused ?? false,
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

describe('foundation lesson drafts in the helper (FO-27, FO-28)', () => {
  it('sends the outline without personal data', () => {
    const text = draftText(OUTLINE);
    expect(text).toContain('Grades: 4, 5');
    expect(text).toContain('Time: 45 minutes');
    expect(text).not.toContain('thandi@example.org');
  });

  it('turns an answer into our lesson format that passes the lesson store checks', () => {
    const d = draftFrom(JSON.stringify(ANSWER), OUTLINE);
    expect(d?.front).toMatchObject({ phase: 1, grades: [4, 5], duration_minutes: 45 });
    expect(d?.front['mechanism']).toBe('crank');
    expect(d?.body).toMatch(/^## Predict\n/);
    expect(d?.body).toContain('## Teacher notes');
    const checked = checkLesson(d?.front, d?.body, true);
    expect(checked.ok ? [] : checked.problems).toEqual([]);
    expect(draftFrom('not json', OUTLINE)).toBeNull();
    expect(draftFrom('{"title":""}', OUTLINE)).toBeNull();
  });

  it('asks, checks and records the draft with its cost', async () => {
    const w = world({ answers: [JSON.stringify(ANSWER)] });
    expect(await runFoundationDrafts(w.env, w.deps)).toEqual({
      done: 1,
      failed: 0,
      skipped: null
    });
    expect(w.asked[0]?.system).toContain('never mains electricity');
    expect(w.calls.map((c) => c.fn)).toEqual([
      'helper_config',
      'helper_month_status',
      'foundation_draft_take',
      'helper_record',
      'foundation_draft_record'
    ]);
    const record = w.calls.at(-1)?.args ?? {};
    expect(record['p_failure']).toBeNull();
    expect(record['p_cost_cents']).toBeGreaterThan(0);
    expect((record['p_draft'] as { front: { title: string } }).front.title).toBe(
      'Bucket-lifting crank'
    );
  });

  it('never keeps an unsafe draft, and records refusals', async () => {
    const unsafe = world({
      answers: [JSON.stringify({ ...ANSWER, run: 'Plug the motor into the mains socket.' })]
    });
    expect((await runFoundationDrafts(unsafe.env, unsafe.deps)).failed).toBe(1);
    expect(unsafe.calls.at(-1)?.args).toMatchObject({ p_draft: null, p_failure: 'unsafe' });
    const refused = world({ answers: ['{}'], refused: true });
    await runFoundationDrafts(refused.env, refused.deps);
    expect(refused.calls.at(-1)?.args).toMatchObject({ p_draft: null, p_failure: 'refused' });
    const off = world({ enabled: false });
    expect((await runFoundationDrafts(off.env, off.deps)).skipped).toBe('off');
  });
});
