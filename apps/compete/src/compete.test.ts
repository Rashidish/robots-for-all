// The competition service (CPT-2): the score comes from the replay, never from the phone; the
// replay matches the editor's run; bad entries are refused before the database is asked.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyCall,
  buildWorld,
  type CallRecord,
  hashText,
  Sim
} from '../../../packages/sim/src/index';
import { SEASON_SPECS, TRYIT_SPECS, WORLD_SPECS } from './content';
import {
  checkCalls,
  courseFor,
  type Env,
  handle,
  replayEntry,
  SERVICE_CLOCK_MOVES,
  tryItFor
} from './handler';
import { steadyMeasures } from '../../../packages/sim/src/tryit';

const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service'
};
const COMP = '33333333-3333-4333-8333-333333333333';
const PROGRAM = 'import rfa_robot\nrfa_robot.motor("left", 100)\nrfa_robot.motor("right", 100)\n';

/** A run as the editor makes it: calls applied live between 20 ms steps (world-link.ts). */
function liveRun(
  worldId: string,
  script: { atMs: number; call: CallRecord['call']; value: number }[],
  stopAtMs: number
) {
  const world = buildWorld(WORLD_SPECS[worldId], { seed: 7, mazeSize: 4 });
  const sim = new Sim(world, { oneMotor: false });
  const calls: CallRecord[] = [];
  let next = 0;
  while (sim.status === 'running' && sim.timeMs < stopAtMs) {
    while (next < script.length && (script[next]?.atMs ?? Infinity) <= sim.timeMs) {
      const c = script[next++];
      if (!c) break;
      applyCall(sim, c);
      calls.push({ step: sim.timeMs / 20, call: c.call, value: c.value });
    }
    sim.advance(20);
  }
  if (sim.status === 'running') sim.stop();
  return { world, calls, report: sim.report(hashText(PROGRAM)), endMs: sim.timeMs };
}

const script = [
  { atMs: 0, call: 'motor_left' as const, value: 80 },
  { atMs: 0, call: 'motor_right' as const, value: 80 },
  { atMs: 1500, call: 'motor_right' as const, value: -40 },
  { atMs: 2200, call: 'motor_right' as const, value: 80 },
  { atMs: 4000, call: 'stop' as const, value: 0 }
];

describe('the content bundled into the service', () => {
  it('has every world and season', () => {
    const files = (dir: string) =>
      readdirSync(new URL(`../../../content/${dir}/`, import.meta.url))
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
        .sort();
    // Nugget levels say "listed": false; competitions never use them, so they aren't bundled.
    const listed = files('worlds').filter(
      (id) =>
        (
          JSON.parse(
            readFileSync(new URL(`../../../content/worlds/${id}.json`, import.meta.url), 'utf8')
          ) as { listed?: boolean }
        ).listed !== false
    );
    expect(Object.keys(WORLD_SPECS).sort()).toEqual(listed);
    expect(Object.keys(SEASON_SPECS).sort()).toEqual(files('seasons'));
    const topics = readdirSync(new URL('../../../content/machines/', import.meta.url)).filter((d) =>
      existsSync(new URL(`../../../content/machines/${d}/try-it.json`, import.meta.url))
    );
    expect(Object.keys(TRYIT_SPECS).sort()).toEqual(topics.sort());
  });
});

describe('replay (CP-5)', () => {
  it('gives the same report as the run in the editor', () => {
    const live = liveRun('rhino-patrol', script, 5000);
    const replayed = replayEntry(live.world, PROGRAM, live.calls, live.endMs);
    expect(replayed).toEqual(live.report);
  });

  it('uses the competition’s maze number and checks a season course', () => {
    const a = courseFor('maze_day', 'bump-maze', 'bump-maze', { number: 11, size: 4 });
    const b = courseFor('maze_day', 'bump-maze', 'bump-maze', { number: 12, size: 4 });
    expect(a?.maze?.seed).toBe(11);
    expect(b?.maze?.seed).toBe(12);
    expect(
      courseFor('sim_challenge', 'simple-maze', 'open-floor', { number: 1, size: 4 })
    ).toBeNull();
    const season = Object.keys(SEASON_SPECS)[0] ?? '';
    const course = Object.values(
      (SEASON_SPECS[season] as { courses: Record<string, string> }).courses
    )[0];
    expect(courseFor('season_run', season, course ?? '', { number: 1, size: 4 })?.id).toBe(course);
    expect(courseFor('season_run', season, 'open-floor', { number: 1, size: 4 })).toBeNull();
  });

  it('refuses calls it can’t read', () => {
    expect(checkCalls([{ step: 0, call: 'motor_left', value: 50 }], 600_000)).toHaveLength(1);
    expect(checkCalls([{ step: 0, call: 'teleport', value: 1 }], 600_000)).toBeNull();
    expect(checkCalls([{ step: 0, call: 'motor_left', value: 500 }], 600_000)).toBeNull();
    expect(
      checkCalls(
        [
          { step: 5, call: 'stop', value: 0 },
          { step: 2, call: 'stop', value: 0 }
        ],
        600_000
      )
    ).toBeNull();
    expect(checkCalls('nope', 600_000)).toBeNull();
  });
});

describe('POST /compete/enter', () => {
  const live = liveRun('rhino-patrol', script, 5000);
  const entry = {
    competition: COMP,
    world: 'rhino-patrol',
    saved_at: '2027-03-02T10:00:00Z',
    program: PROGRAM,
    calls: live.calls,
    end_ms: live.endMs,
    // A phone can send anything; the service never reads a score from it.
    score: 9999
  };
  const request = (body: unknown, token: string | null = 'learner-token') =>
    new Request('https://robotsforall.org.za/compete/enter', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body)
    });

  function fakeDb(fail?: { fn: string; status: number; message: string }, where = 'organiser') {
    const calls: { fn: string; auth: string; args: Record<string, unknown> }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      const fn = url.split('/rpc/')[1] ?? '';
      const args = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ fn, auth: new Headers(init.headers).get('authorization') ?? '', args });
      if (fail?.fn === fn) {
        return new Response(JSON.stringify({ message: fail.message }), { status: fail.status });
      }
      if (fn === 'start_competition_entry') {
        return Response.json([
          {
            ticket: 't1',
            format: 'sim_challenge',
            world_id: 'rhino-patrol',
            maze_number: 7,
            maze_size: 4
          }
        ]);
      }
      if (fn === 'service_rerun_plan') {
        return Response.json([{ where_runs: where, share: 0.05, ms: 100 }]);
      }
      return Response.json([{ entry: 'e1', attempts: 1, best: 'e1' }]);
    }) as typeof fetch;
    return { calls, fetch: fakeFetch };
  }

  it('asks as the entrant, replays, and records the replayed score as the service', async () => {
    const db = fakeDb();
    const res = await handle(request(entry), env, db);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { best: boolean; report: { score?: number } };
    expect(body.best).toBe(true);
    expect(db.calls.map((c) => [c.fn, c.auth])).toEqual([
      ['start_competition_entry', 'Bearer learner-token'],
      ['record_competition_entry', 'Bearer service']
    ]);
    const recorded = db.calls[1]?.args ?? {};
    expect(recorded['p_ticket']).toBe('t1');
    expect(recorded['p_score']).toBe(live.report.score ?? null);
    expect(recorded['p_score']).not.toBe(9999);
    expect(recorded['p_time_ms']).toBe(live.report.timeMs);
    expect(recorded['p_program_hash']).toBe(hashText(PROGRAM));
    expect(body.report).toEqual(live.report);
    // What a rerun needs (CPT-2b): no seed from this older entry, the calls packed.
    expect(recorded['p_seed']).toBeNull();
    expect(recorded['p_inputs']).toBeNull();
    expect(recorded['p_calls']).toEqual(
      live.calls.map((c) => [
        c.step,
        ['motor_left', 'motor_right', 'stop', 'pen'].indexOf(c.call),
        c.value
      ])
    );
  });

  it('keeps the random seed for the rerun and refuses one that isn’t a 32-bit number', async () => {
    const db = fakeDb();
    expect((await handle(request({ ...entry, seed: 4294967295 }), env, db)).status).toBe(200);
    expect(db.calls[1]?.args['p_seed']).toBe(4294967295);
    for (const seed of [-1, 2 ** 32, 1.5, '7']) {
      expect((await handle(request({ ...entry, seed }), env, fakeDb())).status).toBe(400);
    }
  });

  it('keeps the learner’s inputs with a seed and refuses ones it can’t read', async () => {
    const db = fakeDb();
    const inputs = [
      [1200, 'buttonA', 1],
      [1300, 'buttonA', 0],
      [1500, 'gesture', 'shake']
    ];
    expect((await handle(request({ ...entry, seed: 1, inputs }), env, db)).status).toBe(200);
    expect(db.calls[1]?.args['p_inputs']).toEqual(inputs);
    const bad = [
      [
        [1300, 'buttonA', 1],
        [1200, 'buttonA', 0]
      ],
      [[0, 'buttonC', 1]],
      [[0, 'buttonA', 2]],
      [[0, 'gesture', 'wave']],
      [[0, 'lightLevel', 300]],
      'buttonA'
    ];
    for (const b of bad) {
      expect((await handle(request({ ...entry, seed: 1, inputs: b }), env, fakeDb())).status).toBe(
        400
      );
    }
  });

  it('reruns on the service after replying, only when the switch says so (CP-5b)', async () => {
    for (const where of ['service', 'organiser']) {
      const db = fakeDb(undefined, where);
      const later: Promise<unknown>[] = [];
      const checked: unknown[] = [];
      const res = await handle(request({ ...entry, seed: 5 }), env, {
        ...db,
        waitUntil: (p) => later.push(p),
        firmware: () => Promise.resolve({} as never),
        check: (_fw, e) => {
          checked.push(e);
          return Promise.resolve({ result: 'mismatch', detail: { at: 0, why: 'time' } });
        }
      });
      expect(res.status).toBe(200);
      await Promise.all(later);
      const fns = db.calls.map((c) => c.fn);
      if (where === 'service') {
        expect(checked).toHaveLength(1);
        expect(checked[0]).toMatchObject({
          seed: 5,
          program: PROGRAM,
          tolerance: { share: 0.05, ms: 100 },
          maxClockMoves: SERVICE_CLOCK_MOVES
        });
        expect(fns).toEqual([
          'start_competition_entry',
          'record_competition_entry',
          'service_rerun_plan',
          'record_service_rerun'
        ]);
        expect(db.calls[3]?.args).toEqual({
          p_entry: 'e1',
          p_result: 'mismatch',
          p_detail: { at: 0, why: 'time' }
        });
      } else {
        expect(checked).toHaveLength(0);
        expect(fns.at(-1)).toBe('service_rerun_plan');
      }
    }
  });

  it('never reruns an entry without a seed, and a failed rerun leaves it waiting', async () => {
    const db = fakeDb(undefined, 'service');
    const later: Promise<unknown>[] = [];
    await handle(request(entry), env, {
      ...db,
      waitUntil: (p) => later.push(p),
      firmware: () => Promise.reject(new Error('x'))
    });
    expect(later).toHaveLength(0);
    const db2 = fakeDb(undefined, 'service');
    await handle(request({ ...entry, seed: 1 }), env, {
      ...db2,
      waitUntil: (p) => later.push(p),
      firmware: () => Promise.reject(new Error('no firmware'))
    });
    expect(await Promise.all(later)).toEqual([null]);
    expect(db2.calls.map((c) => c.fn)).not.toContain('record_service_rerun');
  });

  it('passes on the database’s refusal (window, attempts) and records nothing', async () => {
    const db = fakeDb({ fn: 'start_competition_entry', status: 400, message: 'no attempts left' });
    const res = await handle(request(entry), env, db);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'no attempts left' });
    expect(db.calls.map((c) => c.fn)).toEqual(['start_competition_entry']);
  });

  it('refuses without a session, a bad run or another course, before recording', async () => {
    const db = fakeDb();
    expect((await handle(request(entry, null), env, db)).status).toBe(401);
    expect(
      (await handle(request({ ...entry, calls: [{ step: 0, call: 'fly', value: 1 }] }), env, db))
        .status
    ).toBe(400);
    expect((await handle(request({ ...entry, program: '' }), env, db)).status).toBe(400);
    expect(db.calls).toEqual([]);
    const other = await handle(request({ ...entry, world: 'open-floor' }), env, db);
    expect(other.status).toBe(400);
    expect(db.calls.map((c) => c.fn)).toEqual(['start_competition_entry']);
    expect(
      (await handle(new Request('https://robotsforall.org.za/compete/x'), env, db)).status
    ).toBe(404);
  });
});

describe('POST /compete/enter for a Try it round (TI-c2d)', () => {
  const machine = tryItFor('gentle_lift')?.machines[0];
  if (!machine) throw new Error('the cam’s Try it is missing');
  const base = { rpm: 20, radius: 30, offset: 8 };
  const exact =
    [...Array(201).keys()]
      .map((i) => i / 10)
      .find((o) => steadyMeasures(machine, { ...base, offset: o })?.['rise'] === 12) ?? NaN;
  const request = (body: unknown) =>
    new Request('https://robotsforall.org.za/compete/enter', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer learner-token' },
      body: JSON.stringify(body)
    });
  function db(format = 'tryit_round') {
    const calls: { fn: string; auth: string; args: Record<string, unknown> }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      const fn = url.split('/rpc/')[1] ?? '';
      const args = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ fn, auth: new Headers(init.headers).get('authorization') ?? '', args });
      if (fn === 'start_competition_entry') return Response.json([{ ticket: 't1', format }]);
      if (fn === 'competition_challenge')
        return Response.json([{ challenge_id: 'gentle_lift', target: 12 }]);
      return Response.json([{ entry: 'e1', attempts: 1, best: 'e1' }]);
    }) as typeof globalThis.fetch;
    return { calls, fetch };
  }
  const entry = (values: unknown) => ({
    competition: COMP,
    saved_at: '2027-03-02T10:00:00Z',
    values,
    solve_ms: 42_000,
    score: 9999
  });

  it('checks the values against the round’s target and records the result as the service', async () => {
    const d = db();
    const res = await handle(request(entry({ ...base, offset: exact })), env, d);
    expect(res.status).toBe(200);
    expect(d.calls.map((c) => [c.fn, c.auth])).toEqual([
      ['start_competition_entry', 'Bearer learner-token'],
      ['competition_challenge', 'Bearer learner-token'],
      ['record_competition_entry', 'Bearer service']
    ]);
    expect(d.calls[2]?.args).toMatchObject({
      p_world: 'gentle-lift',
      p_status: 'done',
      p_score: 100,
      p_time_ms: 42_000
    });
  });

  it('records a miss as failed, and refuses settings it can’t read or another format', async () => {
    const d = db();
    await handle(request(entry({ ...base, offset: 0 })), env, d);
    expect(d.calls[2]?.args).toMatchObject({ p_status: 'failed', p_score: 0 });
    expect((await handle(request(entry({ rpm: 20 })), env, db())).status).toBe(400);
    expect((await handle(request(entry(base)), env, db('sim_challenge'))).status).toBe(400);
  });
});
