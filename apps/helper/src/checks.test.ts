// AI checks of lesson hand-ins (submissions SUB-4a1).
import { describe, expect, it } from 'vitest';
import { CHECK_PROMPT, type CheckRun, handInText, parseVerdict, runChecks } from './checks.ts';
import type { JudgeEnv, JudgeProvider } from './judge.ts';

const RUN: CheckRun = {
  run_id: '55555555-5555-4555-8555-555555555555',
  lesson: 'p2-blink-01',
  runs: true,
  notes: ['I made the heart blink. Ask Thandi Mokoena on 082 555 1234 if it breaks.'],
  code_key: 'sub/abc/66666666-6666-4666-8666-666666666666'
};
const LESSON = {
  id: 'p2-blink-01',
  title: 'Blink a heart',
  grades: [4, 5],
  parts: [{ item: 'micro:bit', qty: 1 }],
  safety: { adult_help: false, notes: ['Battery pack only.'] },
  body: 'Make the heart blink every second.'
};
const PROGRAM = { format: 'robot-for-all-program', python: 'from microbit import *\n' };
const b64 = (s: string) => btoa(s);

function world(
  opts: { answers?: string[]; enabled?: boolean; filesOk?: boolean; run?: CheckRun } = {}
) {
  const run = opts.run ?? RUN;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { system: string; text: string; model: string; images: number }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/lessons/p2-blink-01.json')) return Response.json(LESSON);
    if (url.endsWith('/files/check')) {
      calls.push({ fn: 'files/check', args: JSON.parse(String(init?.body)) });
      if (opts.filesOk === false) return new Response('', { status: 502 });
      return Response.json({
        files: [
          { key: RUN.code_key, type: 'application/json', data: b64(JSON.stringify(PROGRAM)) },
          ...(run.photo_keys ?? []).map((key) => ({ key, type: 'image/webp', data: b64('RIFF') }))
        ]
      });
    }
    const fn = url.split('/rpc/')[1] ?? '';
    const args = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ fn, args });
    const body =
      fn === 'helper_config'
        ? { enabled: opts.enabled ?? true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'ai_checks_take'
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
  const env: JudgeEnv = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service',
    JUDGE_KEY: 'k'.repeat(40),
    SITE_URL: 'https://site.example'
  } as JudgeEnv;
  return { calls, asked, env, deps: { fetch: fetcher, now: () => 0, judge } };
}

describe('AI checks of hand-ins (SUB-4a1)', () => {
  it('reads only answers from the fixed lists, and drops tips for things not handed in', () => {
    const good = '{"verdict":"looks_good","code_tip":"none","notes_tip":"none","confidence":0.9}';
    expect(parseVerdict(good, RUN)).toEqual({
      verdict: 'looks_good',
      code_tip: 'none',
      notes_tip: 'none',
      photo_tip: 'none',
      confidence: 0.9
    });
    const tips =
      '{"verdict":"have_a_look","code_tip":"code_unfinished","notes_tip":"notes_short","confidence":4}';
    expect(parseVerdict(tips, { ...RUN, code_key: null, notes: [] })).toEqual({
      verdict: 'have_a_look',
      code_tip: 'none',
      notes_tip: 'none',
      photo_tip: 'none',
      confidence: 1
    });
    expect(parseVerdict(tips, RUN)?.code_tip).toBe('code_unfinished');
    expect(
      parseVerdict('{"verdict":"great","code_tip":"none","notes_tip":"none","confidence":1}', RUN)
    ).toBeNull();
    expect(
      parseVerdict(
        '{"verdict":"looks_good","code_tip":"notes_short","notes_tip":"none","confidence":1}',
        RUN
      )
    ).toBeNull();
    expect(parseVerdict('not json', RUN)).toBeNull();
  });

  it('sends the hand-in without names or phone numbers', () => {
    const files = [
      { key: RUN.code_key ?? '', type: 'application/json', data: b64(JSON.stringify(PROGRAM)) }
    ];
    const text = handInText(RUN, 'Lesson: Blink a heart', files);
    expect(text).toContain('Ran in the simulator without an error: yes');
    expect(text).toContain('from microbit import');
    expect(text).not.toContain('082 555 1234');
    expect(handInText({ ...RUN, code_key: null, runs: null }, 'L', [])).toContain(
      '(none handed in)'
    );
  });

  it('takes, asks, records the cost and the verdict', async () => {
    const w = world({
      answers: ['{"verdict":"looks_good","code_tip":"none","notes_tip":"none","confidence":0.8}']
    });
    expect(await runChecks(w.env, w.deps)).toEqual({ checked: 1, waiting: 0, skipped: null });
    expect(w.asked[0]?.system).toBe(CHECK_PROMPT);
    expect(w.asked[0]?.model).toBe('claude-haiku-5-5');
    expect(w.asked[0]?.text).toContain('Blink a heart');
    expect(w.calls.map((c) => c.fn)).toEqual([
      'helper_config',
      'helper_month_status',
      'ai_checks_take',
      'files/check',
      'helper_record',
      'ai_check_record'
    ]);
    expect(w.calls[3]?.args).toEqual({ run: RUN.run_id });
    expect(w.calls.at(-1)?.args).toMatchObject({
      p_run: RUN.run_id,
      p_verdict: 'looks_good',
      p_prompt: 'check-2'
    });
  });

  it('shows the model the photos of the build and records a photo tip (SUB-4b)', async () => {
    const photos = ['sub/abc/77777777-7777-4777-8777-777777777777'];
    const w = world({
      run: { ...RUN, code_key: null, photo_keys: photos },
      answers: [
        '{"verdict":"have_a_look","code_tip":"code_unfinished","notes_tip":"none","photo_tip":"photo_unclear","confidence":0.7}'
      ]
    });
    expect((await runChecks(w.env, w.deps)).checked).toBe(1);
    expect(w.asked[0]?.images).toBe(1);
    expect(w.asked[0]?.text).toContain('Photos of the build: 1');
    expect(w.calls.at(-1)?.args).toMatchObject({
      p_code_tip: 'none',
      p_photo_tip: 'photo_unclear'
    });
    const bad =
      '{"verdict":"looks_good","code_tip":"none","notes_tip":"none","photo_tip":"pretty","confidence":1}';
    expect(parseVerdict(bad, { ...RUN, photo_keys: photos })).toBeNull();
  });

  it('leaves the hand-in waiting when the files or the answer fail', async () => {
    const noFiles = world({ filesOk: false });
    expect(await runChecks(noFiles.env, noFiles.deps)).toEqual({
      checked: 0,
      waiting: 1,
      skipped: null
    });
    expect(noFiles.asked).toEqual([]);
    const bad = world({ answers: ['nonsense'] });
    expect((await runChecks(bad.env, bad.deps)).waiting).toBe(1);
    expect(bad.calls.map((c) => c.fn)).not.toContain('ai_check_record');
  });

  it('does nothing while the helper is off or no provider is set', async () => {
    const off = world({ enabled: false });
    expect((await runChecks(off.env, off.deps)).skipped).toBe('off');
    const w = world();
    expect((await runChecks(w.env, { fetch: w.deps.fetch, now: () => 0 })).skipped).toBe(
      'provider'
    );
    expect(w.calls.map((c) => c.fn)).not.toContain('ai_checks_take');
  });
});
