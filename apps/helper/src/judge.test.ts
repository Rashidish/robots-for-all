// The project library's AI judge (PL-a2): gate checks before any AI call, the checklist read from
// the model's JSON, appeals asked twice, and shares left waiting when anything is missing.
import { describe, expect, it } from 'vitest';
import {
  circuitFileOk,
  filesGate,
  type JudgeEnv,
  type JudgeProvider,
  JUDGE_PROMPT,
  JUDGE_PROMPT_VERSION,
  maxVolts,
  parseChecklist,
  partsGate,
  projectText,
  type Run,
  runJudge,
  SECOND_PROMPT,
  wordsGate
} from './judge';

const RUN_ID = '22222222-2222-4222-8222-222222222222';
const PHOTO = `sub/${'a'.repeat(64)}/11111111-1111-4111-8111-111111111111`;
const CODE = `sub/${'a'.repeat(64)}/33333333-3333-4333-8333-333333333333`;

const run = (over: Partial<Run> = {}): Run => ({
  run_id: RUN_ID,
  title: 'Waving rhino',
  description: 'A cardboard rhino that waves its head when you turn the crank.',
  difficulty: 1,
  phase: 1,
  grades: [4],
  parts: [{ part: 'cardboard-thin', qty: 2 }],
  safety_notes: ['Ask an adult to cut the slots.'],
  adult_help: true,
  steps: ['Cut out the parts.'],
  photo_keys: [PHOTO],
  code_key: CODE,
  strict_rules: true,
  appeal: false,
  ...over
});
const files = () => [
  { key: PHOTO, type: 'image/webp', data: btoa('RIFF....WEBP') },
  {
    key: CODE,
    type: 'application/json',
    data: btoa(JSON.stringify({ name: 'Zola rhino', blocks: [{ type: 'show_icon' }] }))
  }
];

const PASS = { pass: true, confidence: 0.97, fixable: false, reason: 'none' };
const CLEAN = {
  child_safety: PASS,
  physical_safety: PASS,
  copyright: PASS,
  appropriate: PASS,
  person: { present: false, confidence: 0.98 },
  quality: 3,
  program_matches: true
};

describe('gate checks (PL-18)', () => {
  it('reads the highest voltage of a catalogue part', () => {
    expect(maxVolts('3–6 V')).toBe(6);
    expect(maxVolts('4.5 V (3 × AA)')).toBe(4.5);
    expect(maxVolts(null)).toBe(0);
  });

  it('lets only safe catalogue parts through', () => {
    const known = new Map([
      ['motor', { id: 'motor', voltage: '3–6 V' }],
      ['big', { id: 'big', voltage: '9 V' }],
      ['coin', { id: 'coin', voltage: '3 V', battery: 'CR2032 coin' }]
    ]);
    expect(partsGate([{ part: 'motor', qty: 1 }], known)).toEqual([]);
    expect(partsGate([{ part: 'nope', qty: 1 }], known)).toEqual(['unsafe_part']);
    expect(partsGate([{ part: 'big', qty: 1 }], known)).toEqual(['unsafe_part']);
    expect(partsGate([{ part: 'coin', qty: 1 }], known)).toEqual(['unsafe_part']);
    expect(partsGate([{ part: 'motor', qty: 0 }], known)).toEqual(['unsafe_part']);
    expect(partsGate(run().parts)).toEqual([]);
  });

  it('checks the files and the words', () => {
    expect(filesGate(run(), files())).toEqual([]);
    expect(filesGate(run(), files().slice(1))).toEqual(['file_rules']);
    const [photo, code] = files();
    expect(
      filesGate(run(), [
        { key: PHOTO, data: photo?.data ?? '', type: 'image/png' },
        ...(code ? [code] : [])
      ])
    ).toEqual(['file_rules']);
    expect(wordsGate(run())).toEqual([]);
    expect(wordsGate(run({ steps: ['Call me on 082 123 4567 for help.'] }))).toEqual(['name']);
    expect(wordsGate(run({ description: 'My name is Thandi and this is my rhino.' }))).toEqual([
      'name'
    ]);
  });

  it('gives the judge the blocks without names or free text', () => {
    const text = projectText(run(), files());
    expect(text).toContain('show_icon');
    expect(text).not.toContain('Zola');
  });
});

describe('reading the checklist', () => {
  it('accepts the schema and turns "none" into no reason', () => {
    const c = parseChecklist(JSON.stringify(CLEAN));
    expect(c?.quality).toBe(3);
    expect((c?.['child_safety'] as { reason: string }).reason).toBe('');
  });

  it('refuses anything else, and a program that doesn’t match scores 1', () => {
    expect(parseChecklist('not json')).toBeNull();
    expect(parseChecklist(JSON.stringify({ ...CLEAN, quality: 9 }))).toBeNull();
    expect(parseChecklist(JSON.stringify({ ...CLEAN, person: {} }))).toBeNull();
    expect(parseChecklist(JSON.stringify({ ...CLEAN, program_matches: false }))?.quality).toBe(1);
  });
});

function world(opts: {
  runs?: Run[];
  answers?: string[];
  enabled?: boolean;
  files?: { status: number; body: unknown };
}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: { system: string; images: number; text: string }[] = [];
  const answers = [...(opts.answers ?? [])];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/files/judge')) {
      const f = opts.files ?? { status: 200, body: { files: files() } };
      return new Response(JSON.stringify(f.body), { status: f.status });
    }
    const fn = url.split('/rpc/')[1] ?? '';
    const args = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ fn, args });
    const body =
      fn === 'helper_config'
        ? { enabled: opts.enabled ?? true }
        : fn === 'helper_month_status'
          ? [{ spend_cents: 10, month_budget_cents: 1000 }]
          : fn === 'library_judge_take'
            ? (opts.runs ?? [run()])
            : null;
    return new Response(body === null ? '' : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const judge: JudgeProvider = {
    async judge(ask) {
      asked.push({ system: ask.system, images: ask.images.length, text: ask.text });
      return {
        json: answers.shift() ?? '',
        refused: false,
        usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 200 }
      };
    }
  };
  const env: JudgeEnv = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service',
    SITE_URL: 'https://site.example',
    JUDGE_KEY: 'j'.repeat(40)
  };
  return { calls, asked, env, deps: { fetch: fetcher, now: () => 0, judge } };
}

describe('a pass of the judge (PL-19)', () => {
  it('asks once with the photos and records the checklist', async () => {
    const w = world({ answers: [JSON.stringify(CLEAN)] });
    expect(await runJudge(w.env, w.deps)).toEqual({
      judged: 1,
      gated: 0,
      waiting: 0,
      skipped: null
    });
    expect(w.asked).toEqual([{ system: JUDGE_PROMPT, images: 1, text: expect.any(String) }]);
    const rec = w.calls.find((c) => c.fn === 'library_judge_record');
    expect(rec?.args).toMatchObject({
      p_run: RUN_ID,
      p_gate: [],
      p_quality: 3,
      p_second: null,
      p_prompt: JUDGE_PROMPT_VERSION
    });
    expect(w.calls.filter((c) => c.fn === 'helper_record')).toHaveLength(1);
  });

  it('records a gate failure without any AI call', async () => {
    const w = world({ runs: [run({ parts: [{ part: 'mains-plug', qty: 1 }] })] });
    expect((await runJudge(w.env, w.deps)).gated).toBe(1);
    expect(w.asked).toEqual([]);
    expect(w.calls.find((c) => c.fn === 'library_judge_record')?.args).toMatchObject({
      p_gate: ['unsafe_part']
    });
  });

  it('asks an appeal twice, the second time with the other prompt', async () => {
    const w = world({
      runs: [run({ appeal: true })],
      answers: [JSON.stringify(CLEAN), JSON.stringify({ ...CLEAN, quality: 2 })]
    });
    await runJudge(w.env, w.deps);
    expect(w.asked.map((a) => a.system)).toEqual([JUDGE_PROMPT, SECOND_PROMPT]);
    expect(w.calls.find((c) => c.fn === 'library_judge_record')?.args).toMatchObject({
      p_quality: 3,
      p_second_quality: 2
    });
  });

  it('leaves the share waiting on a bad answer, missing files, or with the helper off', async () => {
    const bad = world({ answers: ['{"quality": 3}'] });
    expect((await runJudge(bad.env, bad.deps)).waiting).toBe(1);
    expect(bad.calls.some((c) => c.fn === 'library_judge_record')).toBe(false);

    const nofiles = world({ files: { status: 404, body: null } });
    expect((await runJudge(nofiles.env, nofiles.deps)).waiting).toBe(1);

    const off = world({ enabled: false });
    expect((await runJudge(off.env, off.deps)).skipped).toBe('off');
    expect(off.calls.some((c) => c.fn === 'library_judge_take')).toBe(false);

    const nokey = world({});
    expect((await runJudge({ ...nokey.env, JUDGE_KEY: '' }, nokey.deps)).skipped).toBe('files');
  });
});

describe('circuits (electronics lab EL-i3a)', () => {
  const CIRCUIT = `sub/${'a'.repeat(64)}/44444444-4444-4444-8444-444444444444`;
  const good = {
    format: 'robot-for-all-circuit',
    version: 1,
    circuit: {
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } },
        { id: 'led1', kind: 'led', at: { '+': 'e5', '-': 'e6' }, props: { colour: 'red' } },
        { id: 'mb1', kind: 'microbit', at: {}, props: { outputs: { P0: 1 } } }
      ],
      wires: [{ id: 'w1', from: '+t5', to: 'mb1.P0' }]
    }
  };
  const file = (c: unknown) => ({
    key: CIRCUIT,
    type: 'application/json',
    data: btoa(JSON.stringify(c))
  });

  it('takes the lab’s own circuit file', () => {
    expect(circuitFileOk(good)).toBe(true);
    expect(filesGate(run({ circuit_key: CIRCUIT }), [...files(), file(good)])).toEqual([]);
  });

  it('holds back anything that could carry words, or a missing file', () => {
    const withPart = (n: number, change: Record<string, string>) => ({
      ...good,
      circuit: {
        ...good.circuit,
        parts: good.circuit.parts.map((p, i) => (i === n ? { ...p, ...change } : p))
      }
    });
    expect(circuitFileOk(withPart(0, { id: 'zola rhino' }))).toBe(false);
    expect(circuitFileOk(withPart(1, { kind: 'thandi' }))).toBe(false);
    const extra = structuredClone(good) as unknown as { circuit: { name?: string } };
    extra.circuit.name = 'Zola';
    expect(circuitFileOk(extra)).toBe(false);
    const wire = structuredClone(good) as unknown as { circuit: { wires: unknown[] } };
    wire.circuit.wires.push({ id: 'w2', from: 'a1', to: 'a2', note: 'Hi Zola' });
    expect(circuitFileOk(wire)).toBe(false);
    expect(circuitFileOk({ ...good, format: 'other' })).toBe(false);
    expect(filesGate(run({ circuit_key: CIRCUIT }), files())).toEqual(['circuit']);
    expect(
      filesGate(run({ circuit_key: CIRCUIT }), [
        ...files(),
        { key: CIRCUIT, type: 'application/json', data: btoa('not json') }
      ])
    ).toEqual(['circuit']);
  });
});
