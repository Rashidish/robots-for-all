// AI-suggested CAPS codes (caps-reference spec §4, CR-5).
import { describe, expect, it } from 'vitest';
import { capsText, codeLines, parseCodes, runCapsSuggest, type CapsRequest } from './caps.ts';
import type { Env } from './handler.ts';
import type { JudgeProvider } from './judge.ts';

const REQ: CapsRequest = {
  id: '44444444-4444-4444-8444-444444444444',
  grades: [3, 4],
  words: 'Crank-powered waving rhino. Email teacher@example.org for help. Learners build a rhino.',
  offered: ['C.1', 'R.5', 'RS.4.3']
};

function world(opts: { answers?: string[]; enabled?: boolean; spent?: number } = {}) {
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
          ? [{ spend_cents: opts.spent ?? 10, month_budget_cents: 1000 }]
          : fn === 'caps_suggest_take'
            ? [REQ]
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ system: ask.system, text: ask.text });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 800, cacheRead: 0, cacheWrite: 0, output: 100 }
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

describe('CAPS suggestions in the helper (CR-5)', () => {
  it('offers only the given codes, with what they cover in the grades', () => {
    expect(codeLines(['R.5', 'RS.4.3'], [3, 4])).toEqual([
      expect.stringMatching(/^- R\.5: Design a simple artefact/),
      expect.stringMatching(/^- RS\.4\.3: Several LEDs/)
    ]);
    expect(codeLines(['R.2'], [8, 9])[0]).toContain('Grade 9: AI robots, exoskeletons');
    expect(codeLines(['R.3'], [0])).toEqual([]); // not taught in Grade R
    const text = capsText(REQ);
    expect(text).toContain('Lesson grades: 3, 4');
    expect(text).not.toContain('teacher@example.org');
  });

  it('reads only well-formed answers', () => {
    expect(parseCodes('{"codes":[{"code":"R.5","reason":"builds"},{"code":3}]}')).toEqual([
      { code: 'R.5', reason: 'builds' }
    ]);
    expect(parseCodes('not json')).toBeNull();
    expect(parseCodes('{"x":1}')).toBeNull();
  });

  it('asks, records the cost and the codes', async () => {
    const w = world({ answers: ['{"codes":[{"code":"R.5","reason":"Learners build a rhino."}]}'] });
    expect(await runCapsSuggest(w.env, w.deps)).toEqual({ done: 1, failed: 0, skipped: null });
    expect(w.asked[0]?.system).toContain('Only use codes from the allowed list');
    expect(w.calls.map((c) => c.fn)).toEqual([
      'helper_config',
      'helper_month_status',
      'caps_suggest_take',
      'helper_record',
      'caps_suggest_record'
    ]);
    expect(w.calls.at(-1)?.args).toEqual({
      p_id: REQ.id,
      p_codes: [{ code: 'R.5', reason: 'Learners build a rhino.' }],
      p_model: 'claude-haiku-5-5'
    });
  });

  it('marks a bad answer failed, and waits when off or over budget', async () => {
    const bad = world({ answers: ['nonsense'] });
    expect(await runCapsSuggest(bad.env, bad.deps)).toEqual({ done: 0, failed: 1, skipped: null });
    expect(bad.calls.at(-1)?.args['p_codes']).toBeNull();
    const off = world({ enabled: false });
    expect((await runCapsSuggest(off.env, off.deps)).skipped).toBe('off');
    const spent = world({ spent: 1000 });
    expect((await runCapsSuggest(spent.env, spent.deps)).skipped).toBe('budget');
    expect(spent.calls.some((c) => c.fn === 'caps_suggest_take')).toBe(false);
  });
});
