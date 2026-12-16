// AI first moderation of formal tasks (assessment ASM-8a).
import { describe, expect, it } from 'vitest';
import type { JudgeEnv, JudgeProvider } from './judge.ts';
import {
  TASK_REVIEW_PROMPT,
  type TaskRun,
  parseFindings,
  runTaskReviews,
  taskText
} from './taskReview.ts';

const RUN: TaskRun = {
  run_id: '77777777-7777-4777-8777-777777777777',
  grade: 5,
  phase: 'intermediate',
  term: 1,
  slot_type: 'practical',
  title: 'Crank rhino build',
  caps_codes: ['R.5', 'C.2'],
  topic: 'Mechanisms',
  marks: 20,
  duration_minutes: 90,
  brief: 'Build a rhino whose head nods. Ask on 082 555 1234 or thabo@school.example for card.',
  memo: 'Award 2 marks for a working crank.',
  rubric_id: 'robotics-project',
  lesson_id: 'p1-crank-01',
  evidence: { code: 'off', notes: 'optional' },
  resources: null,
  language: 'en'
};
const GOOD = JSON.stringify({
  findings: [
    { area: 'marks', level: 'blocking', finding: 'The memo adds to 2, not 20.', fix: 'Add marks.' },
    { area: 'caps', level: 'ok', finding: 'Codes fit.', fix: 'nothing' },
    { area: 'marks', level: 'ok', finding: 'A second marks finding is ignored.', fix: '' },
    { area: 'colour', level: 'ok', finding: 'Not an area.', fix: '' }
  ]
});

function world(opts: { answers?: string[]; enabled?: boolean } = {}) {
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
          : fn === 'ai_task_review_take'
            ? [RUN]
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ system: ask.system, text: ask.text });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 900, cacheRead: 0, cacheWrite: 0, output: 200 }
      };
    }
  };
  const env = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service'
  } as JudgeEnv;
  return { calls, asked, env, deps: { fetch: fetcher, now: () => 0, judge } };
}

describe('AI first moderation of tasks (ASM-8a)', () => {
  it('keeps one finding per known area, with no fix for an OK', () => {
    expect(parseFindings(GOOD)).toEqual([
      {
        area: 'marks',
        level: 'blocking',
        finding: 'The memo adds to 2, not 20.',
        fix: 'Add marks.'
      },
      { area: 'caps', level: 'ok', finding: 'Codes fit.', fix: null }
    ]);
    expect(parseFindings('nonsense')).toBeNull();
    expect(parseFindings('{"findings": []}')).toBeNull();
  });

  it('sends the task without phone numbers or email addresses', () => {
    const text = taskText(RUN);
    expect(text).toContain('Grade 5 (intermediate phase), term 1, practical');
    expect(text).toContain('Award 2 marks');
    expect(text).not.toMatch(/082 555 1234|thabo@/);
    expect(TASK_REVIEW_PROMPT).toMatch(/Departmental Head .* decides/);
  });

  it('records the findings of a good answer and leaves a bad one waiting', async () => {
    const w = world({ answers: [GOOD] });
    expect(await runTaskReviews(w.env, w.deps)).toEqual({ reviewed: 1, waiting: 0, skipped: null });
    expect(w.calls.find((c) => c.fn === 'ai_task_review_take')?.args).toMatchObject({
      p_prompt: 'task-1'
    });
    const rec = w.calls.find((c) => c.fn === 'ai_task_review_record');
    expect(rec?.args).toMatchObject({ p_run: RUN.run_id, p_prompt: 'task-1' });
    expect(rec?.args['p_findings']).toHaveLength(2);
    const bad = world({ answers: ['{"no": 1}'] });
    expect(await runTaskReviews(bad.env, bad.deps)).toEqual({
      reviewed: 0,
      waiting: 1,
      skipped: null
    });
    expect(bad.calls.some((c) => c.fn === 'ai_task_review_record')).toBe(false);
  });

  it('does nothing while the helper is off', async () => {
    const w = world({ enabled: false });
    expect(await runTaskReviews(w.env, w.deps)).toEqual({
      reviewed: 0,
      waiting: 0,
      skipped: 'off'
    });
    expect(w.asked).toEqual([]);
  });
});
