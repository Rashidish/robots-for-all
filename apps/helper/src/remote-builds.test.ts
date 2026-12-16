// The AI's first score of remote build challenges (SUB-4d3).
import { describe, expect, it } from 'vitest';
import type { JudgeEnv, JudgeProvider } from './judge.ts';
import {
  BUILD_PROMPT,
  type BuildRun,
  entryText,
  parseScore,
  runRemoteBuilds
} from './remote-builds.ts';

const RUN: BuildRun = {
  run_id: '77777777-7777-4777-8777-777777777777',
  brief: 'Build a robot arm that lifts a bottle top.',
  notes: ['We made the arm. Call Sipho Dlamini on 082 555 1234 for help.'],
  photo_keys: ['sub/abc/88888888-8888-4888-8888-888888888888']
};
const GOOD = '{"works":4,"design":3,"explain":5,"teamwork":2,"confidence":0.7}';

function world(
  opts: { answers?: string[]; run?: BuildRun; filesOk?: boolean; images?: boolean } = {}
) {
  const run = opts.run ?? RUN;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { system: string; text: string; model: string; images: number }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/files/check')) {
      calls.push({ fn: 'files/check', args: JSON.parse(String(init?.body)) });
      if (opts.filesOk === false) return new Response('', { status: 502 });
      return Response.json({
        files:
          opts.images === false
            ? []
            : run.photo_keys.map((key) => ({ key, type: 'image/webp', data: btoa('RIFF') }))
      });
    }
    const fn = url.split('/rpc/')[1] ?? '';
    const args = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ fn, args });
    const body =
      fn === 'helper_config'
        ? { enabled: true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'remote_build_ai_take'
            ? [run]
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({
        system: ask.system,
        text: ask.text,
        model: ask.model,
        images: ask.images.length
      });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 900, cacheRead: 0, cacheWrite: 0, output: 40 }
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

describe('AI first score of remote builds (SUB-4d3)', () => {
  it('reads only whole points from 0 to 5 and a confidence', () => {
    expect(parseScore(GOOD)).toEqual({
      works: 4,
      design: 3,
      explain: 5,
      teamwork: 2,
      confidence: 0.7
    });
    expect(parseScore('{"works":9,"design":-1,"explain":2.6,"teamwork":0,"confidence":3}')).toEqual(
      { works: 5, design: 0, explain: 3, teamwork: 0, confidence: 1 }
    );
    expect(
      parseScore('{"works":"4","design":3,"explain":5,"teamwork":2,"confidence":1}')
    ).toBeNull();
    expect(parseScore('{"works":4,"design":3,"explain":5,"teamwork":2}')).toBeNull();
    expect(parseScore('nope')).toBeNull();
  });

  it('sends the entry without names or phone numbers', () => {
    const text = entryText(RUN);
    expect(text).toContain('robot arm');
    expect(text).toContain('Photos of the build: 1');
    expect(text).not.toContain('082 555 1234');
  });

  it('takes, asks with the photos, records the cost and the score', async () => {
    const w = world({ answers: [GOOD] });
    expect(await runRemoteBuilds(w.env, w.deps)).toEqual({ scored: 1, waiting: 0, skipped: null });
    expect(w.asked[0]).toMatchObject({
      system: BUILD_PROMPT,
      model: 'claude-haiku-5-5',
      images: 1
    });
    expect(w.calls.map((c) => c.fn)).toEqual([
      'helper_config',
      'helper_month_status',
      'remote_build_ai_take',
      'files/check',
      'helper_record',
      'remote_build_ai_record'
    ]);
    expect(w.calls.at(-1)?.args).toMatchObject({
      p_run: RUN.run_id,
      p_works: 4,
      p_design: 3,
      p_explain: 5,
      p_teamwork: 2,
      p_confidence: 0.7,
      p_prompt: 'build-1'
    });
  });

  it('waits when the photos cannot be fetched or seen, or the answer is no score', async () => {
    for (const w of [
      world({ answers: [GOOD], filesOk: false }),
      world({ answers: [GOOD], images: false }),
      world({ answers: ['{"works":4}'] })
    ]) {
      expect(await runRemoteBuilds(w.env, w.deps)).toEqual({
        scored: 0,
        waiting: 1,
        skipped: null
      });
      expect(w.calls.some((c) => c.fn === 'remote_build_ai_record')).toBe(false);
    }
  });

  it('does nothing without a provider or the judge key', async () => {
    const w = world();
    expect(await runRemoteBuilds(w.env, { fetch: w.deps.fetch, now: () => 0 })).toMatchObject({
      skipped: 'provider'
    });
    expect(
      await runRemoteBuilds({ ...w.env, JUDGE_KEY: undefined } as unknown as JudgeEnv, w.deps)
    ).toMatchObject({ skipped: 'files' });
  });
});
