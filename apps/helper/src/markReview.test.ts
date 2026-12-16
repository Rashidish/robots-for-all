// AI first moderation of marking (assessment ASM-8b1).
import { describe, expect, it } from 'vitest';
import type { JudgeEnv, JudgeProvider } from './judge.ts';
import {
  MARK_REVIEW_PROMPT,
  type MarkRun,
  parseView,
  runMarkReviews,
  workText
} from './markReview.ts';

const RUN: MarkRun = {
  run_id: '88888888-8888-4888-8888-888888888888',
  grade: 5,
  title: 'Crank rhino build',
  marks: 20,
  brief: 'Build a rhino whose head nods when you turn the crank.',
  memo: 'Award 2 marks for a working crank.',
  rubric_id: null,
  scores: { kind: 'marks', marks: [12, 3.5] },
  percent: 77.5,
  runs: null,
  notes: ['My rhino nods. Call me on 082 555 1234.'],
  code_key: null,
  photo_keys: ['sub/abc/99999999-9999-4999-8999-999999999999']
};

function world(opts: { answers?: string[]; filesOk?: boolean } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { text: string; images: number }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/files/moderate')) {
      calls.push({ fn: 'files/moderate', args: JSON.parse(String(init?.body)) });
      if (opts.filesOk === false) return new Response('', { status: 502 });
      return Response.json({
        files: RUN.photo_keys.map((key) => ({ key, type: 'image/webp', data: btoa('RIFF') }))
      });
    }
    const fn = url.split('/rpc/')[1] ?? '';
    calls.push({ fn, args: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
    const body =
      fn === 'helper_config'
        ? { enabled: true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'ai_marking_take'
            ? [RUN]
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ text: ask.text, images: ask.images.length });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 1200, cacheRead: 0, cacheWrite: 0, output: 80 }
      };
    }
  };
  const env = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service',
    JUDGE_KEY: 'k'.repeat(40),
    SITE_URL: 'https://site.example'
  } as JudgeEnv;
  return { calls, asked, env, deps: { fetch: fetcher, now: () => 0, judge } };
}

describe('AI first moderation of marking (ASM-8b1)', () => {
  it('reads a view from the fixed list, kept within range', () => {
    expect(
      parseView('{"view":"lower","percent":140,"confidence":2,"note":"No nod shown."}')
    ).toEqual({ view: 'lower', percent: 100, confidence: 1, note: 'No nod shown.' });
    expect(parseView('{"view":"maybe","percent":50,"confidence":0.5,"note":""}')).toBeNull();
    expect(parseView('not json')).toBeNull();
  });

  it('shows the teacher’s marks and the work, without contact details', () => {
    const text = workText(RUN, []);
    expect(text).toContain('"marks":[12,3.5]');
    expect(text).toContain('77.5%');
    expect(text).toContain('Photos of the build: 1');
    expect(text).not.toContain('082 555 1234');
    expect(MARK_REVIEW_PROMPT).toMatch(/never shown to the learner/);
  });

  it('fetches the run’s photos, asks, and records the view', async () => {
    const w = world({
      answers: ['{"view":"agree","percent":75,"confidence":0.8,"note":"The crank turns the head."}']
    });
    expect(await runMarkReviews(w.env, w.deps)).toEqual({
      reviewed: 1,
      waiting: 0,
      skipped: null
    });
    expect(w.asked[0]?.images).toBe(1);
    expect(w.calls.find((c) => c.fn === 'ai_marking_take')?.args).toEqual({
      p_limit: 10,
      p_prompt: 'mark-1'
    });
    expect(w.calls.find((c) => c.fn === 'files/moderate')?.args).toEqual({ run: RUN.run_id });
    expect(w.calls.find((c) => c.fn === 'ai_marking_record')?.args).toMatchObject({
      p_run: RUN.run_id,
      p_view: 'agree',
      p_percent: 75,
      p_prompt: 'mark-1'
    });
  });

  it('leaves the work waiting when the files or the answer fail', async () => {
    const noFiles = world({ filesOk: false });
    expect(await runMarkReviews(noFiles.env, noFiles.deps)).toMatchObject({ waiting: 1 });
    expect(noFiles.asked).toEqual([]);
    const bad = world({ answers: ['{}'] });
    expect(await runMarkReviews(bad.env, bad.deps)).toMatchObject({ reviewed: 0, waiting: 1 });
    expect(bad.calls.some((c) => c.fn === 'ai_marking_record')).toBe(false);
  });
});
