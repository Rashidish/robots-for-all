// The competition service (competitions spec CP-4, CP-5, §6). Served on our own hostname at
// /compete/. The only place a competition score is written.
//   POST /compete/enter  {competition, world, saved_at, program, calls, end_ms?, seed?, inputs?}
//        with the entrant's own session (a learner's, or an adult's in an adults or teachers
//        bracket). The database checks who may enter, the window on its own clock and the
//        attempts left, and gives a five-minute ticket; this service replays the recorded robot
//        calls in the simulator engine on the competition's course (with its maze number), and
//        records the run it got, never a score sent by the phone.
//   POST /compete/enter  {competition, saved_at, values, solve_ms?} for a Try it round (TI-c2d):
//        the machine's slider values; this service works out the machine's measure from them
//        and checks it against the round's one target, never a result sent by the phone.
// What the replay covers (spec §6, packages/sim/src/replay.ts): the robot calls the program made,
// step by step, so the score is the engine's. Running the learner's MicroPython itself here comes
// later (CPT-2b); the program is kept with the entry for that and for appeals.
import { checkRoundEntry, type TryItFile } from '../../../packages/sim/src/tryit';
import {
  buildSeason,
  buildWorld,
  type CallRecord,
  hashText,
  MAX_RECORDED_CALLS,
  replay,
  type RunReport,
  type World
} from '../../../packages/sim/src/index';
import {
  checkEntry,
  type EntryCheck,
  type Firmware,
  packCalls,
  usesRightMotor
} from '../../../packages/rerun/src/index';
import { checkInputs, type RunInput } from '../../../packages/rerun/src/inputs';
import { SEASON_SPECS, TRYIT_SPECS, WORLD_SPECS } from './content';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the entrant. */
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  /** Workers rate limiting binding (wrangler.jsonc); absent in tests and local runs. */
  BY_ADDRESS?: RateLimiter;
}

export interface Deps {
  fetch: typeof fetch;
  /** Keeps work going after the reply (the Worker's ctx.waitUntil). */
  waitUntil?: (work: Promise<unknown>) => void;
  /** The simulator firmware, for reruns on the service (CP-5b). */
  firmware?: () => Promise<Firmware>;
  /** Stand-in for checkEntry in tests. */
  check?: typeof checkEntry;
}

/** Most clock moves a rerun may take on the service (well inside a paid Worker's 30 s). */
export const SERVICE_CLOCK_MOVES = 1_500_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CALLS = new Set(['motor_left', 'motor_right', 'stop', 'pen']);
/** Longest program kept (the database agrees). */
export const MAX_PROGRAM = 65_536;
/** Longest run replayed: the simulator's own limit. */
export const MAX_RUN_MS = 600_000;

const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });

async function rpc<T>(
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>,
  asUser?: string
) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: asUser ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${asUser ?? env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // Database messages are written for people (the window, attempts) and hold no names.
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    const status = res.status === 401 ? 401 : res.status === 403 ? 403 : 400;
    return { ok: false as const, status, message };
  }
  return { ok: true as const, body: body as T };
}

/** The robot calls, checked: known calls, steps in order, values in range. Null if not. */
export function checkCalls(raw: unknown, maxMs: number): CallRecord[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_RECORDED_CALLS) return null;
  const out: CallRecord[] = [];
  let last = 0;
  for (const c of raw as unknown[]) {
    if (typeof c !== 'object' || c === null) return null;
    const { step, call, value } = c as Record<string, unknown>;
    if (typeof step !== 'number' || !Number.isInteger(step) || step < last) return null;
    if (step * 20 > maxMs) return null;
    if (typeof call !== 'string' || !CALLS.has(call)) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 100) return null;
    out.push({ step, call: call as CallRecord['call'], value });
    last = step;
  }
  return out;
}

/** The on-screen micro:bit's random seed: a whole number below 2³², or absent. */
export function checkSeed(raw: unknown): number | null | undefined {
  if (raw === undefined || raw === null) return null;
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < 2 ** 32
    ? raw
    : undefined;
}

/** The course to replay on: the competition's world, or one of its season's courses. */
export function courseFor(
  format: string,
  competitionWorld: string,
  entered: string,
  maze: { number: number; size: number }
): World | null {
  let id = competitionWorld;
  if (format === 'season_run') {
    const spec = SEASON_SPECS[competitionWorld];
    if (!spec) return null;
    const season = buildSeason(spec, new Set(Object.keys(WORLD_SPECS)));
    if (!Object.values(season.courses).includes(entered)) return null;
    id = entered;
  } else if (entered !== competitionWorld) {
    return null;
  }
  const spec = WORLD_SPECS[id];
  if (!spec) return null;
  return buildWorld(spec, { seed: maze.number, mazeSize: maze.size });
}

/** Replays one entry's run: the same engine, steps and robot as the editor (M4 FR-14). */
export function replayEntry(
  world: World,
  program: string,
  calls: readonly CallRecord[],
  endMs: number | undefined
): RunReport {
  const sim = replay(world, calls, {
    oneMotor: !usesRightMotor(program),
    ...(endMs === undefined ? {} : { endMs })
  });
  return sim.report(hashText(program));
}

interface RerunInput {
  world: World;
  program: string;
  calls: CallRecord[];
  inputs: RunInput[];
  seed: number;
  endMs?: number;
}

/**
 * Reruns one entry on the service and keeps the result (CP-5a, CP-5b), if the switch is on
 * `service`. Anything that goes wrong leaves the entry waiting, for the organiser's device.
 */
export async function rerunOnService(
  env: Env,
  deps: Deps,
  entry: string,
  competition: string,
  input: RerunInput
): Promise<EntryCheck | null> {
  try {
    const plan = await rpc<{ where_runs: string; share: number; ms: number }[]>(
      env,
      deps,
      'service_rerun_plan',
      { p_competition: competition }
    );
    const p = plan.ok ? plan.body[0] : undefined;
    if (!p || p.where_runs !== 'service' || !deps.firmware) return null;
    const check = deps.check ?? checkEntry;
    const result = await check(await deps.firmware(), {
      ...input,
      tolerance: { share: Number(p.share), ms: p.ms },
      maxClockMoves: SERVICE_CLOCK_MOVES
    });
    await rpc(env, deps, 'record_service_rerun', {
      p_entry: entry,
      p_result: result.result,
      p_detail: result.detail
    });
    return result;
  } catch {
    return null;
  }
}

interface Ticket {
  ticket: string;
  format: string;
  world_id: string;
  maze_number: number;
  maze_size: number;
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname !== '/compete/enter') return reply(404, { message: 'not found' });
  if (request.method !== 'POST') return reply(405, { message: 'POST only' });
  const address = request.headers.get('cf-connecting-ip') ?? 'local';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: address })).success) {
    return reply(429, { message: 'too many entries: try again in a minute' });
  }
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return reply(401, { message: 'sign in to enter' });

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_PROGRAM + 600_000) return reply(413, { message: 'entry too big' });
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return reply(400, { message: 'not JSON' });
  }
  if ('values' in body) return enterRound(body, token, env, deps);
  const {
    competition,
    world,
    saved_at: savedAt,
    program,
    calls,
    end_ms: endMs,
    seed,
    inputs
  } = body;
  if (typeof competition !== 'string' || !UUID.test(competition)) {
    return reply(400, { message: 'which competition?' });
  }
  if (typeof world !== 'string' || !ID.test(world)) return reply(400, { message: 'which course?' });
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) {
    return reply(400, { message: 'when was it saved?' });
  }
  if (typeof program !== 'string' || program.length === 0 || program.length > MAX_PROGRAM) {
    return reply(400, { message: 'the program is missing or too long' });
  }
  if (
    endMs !== undefined &&
    (typeof endMs !== 'number' || !Number.isInteger(endMs) || endMs < 0 || endMs > MAX_RUN_MS)
  ) {
    return reply(400, { message: 'bad stop time' });
  }
  const checked = checkCalls(calls, MAX_RUN_MS);
  if (!checked) return reply(400, { message: 'the run can’t be read' });
  const runSeed = checkSeed(seed);
  if (runSeed === undefined) return reply(400, { message: 'bad random seed' });
  const runInputs = checkInputs(inputs, MAX_RUN_MS);
  if (!runInputs) return reply(400, { message: 'the button presses can’t be read' });

  // As the entrant: may they enter, inside the window, with attempts left?
  const started = await rpc<Ticket[]>(
    env,
    deps,
    'start_competition_entry',
    { p_id: competition, p_saved_at: new Date(savedAt).toISOString() },
    token
  );
  if (!started.ok) return reply(started.status, { message: started.message });
  const ticket = started.body[0];
  if (!ticket) return reply(400, { message: 'you can’t enter this competition' });

  const course = courseFor(ticket.format, ticket.world_id, world, {
    number: ticket.maze_number,
    size: ticket.maze_size
  });
  if (!course) return reply(400, { message: 'this course isn’t in the competition' });
  const report = replayEntry(course, program, checked, endMs);

  const recorded = await rpc<{ entry: string; attempts: number; best: string }[]>(
    env,
    deps,
    'record_competition_entry',
    {
      p_ticket: ticket.ticket,
      p_world: course.id,
      p_program_hash: report.programHash,
      p_program: program,
      p_status: report.status,
      p_time_ms: report.timeMs,
      p_score: report.score ?? null,
      p_bumps: report.bumps,
      p_distance: report.distance,
      p_report: report,
      // For the rerun (CPT-2b): an entry from an older editor has no seed and is never rerun.
      p_seed: runSeed,
      p_calls: packCalls(checked),
      p_inputs: runSeed === null ? null : runInputs
    }
  );
  if (!recorded.ok) return reply(recorded.status, { message: recorded.message });
  const row = recorded.body[0];
  // After the reply: rerun the program here when the back-office switch says so (CP-5b).
  if (runSeed !== null && row?.entry && deps.waitUntil && deps.firmware) {
    deps.waitUntil(
      rerunOnService(env, deps, row.entry, competition, {
        world: course,
        program,
        calls: checked,
        inputs: runInputs,
        seed: runSeed,
        ...(endMs === undefined ? {} : { endMs })
      })
    );
  }
  return reply(200, {
    entry: row?.entry,
    attempts: row?.attempts,
    best: row?.best === row?.entry,
    report
  });
}

/** The Try it with this challenge, from the ones bundled into the service. */
export function tryItFor(challenge: string): TryItFile | null {
  for (const raw of Object.values(TRYIT_SPECS)) {
    const file = raw as TryItFile;
    if ((file.challenges ?? []).some((c) => c.id === challenge)) return file;
  }
  return null;
}

/**
 * An entry to a Try it round (TI-c2d): the slider values are checked here against the round's
 * challenge and target, read from the database as the entrant; the entry goes in like any other,
 * with the challenge (in hyphens) as its course and the values as its "program".
 */
async function enterRound(
  body: Record<string, unknown>,
  token: string,
  env: Env,
  deps: Deps
): Promise<Response> {
  const { competition, saved_at: savedAt, values, solve_ms: solveMs } = body;
  if (typeof competition !== 'string' || !UUID.test(competition)) {
    return reply(400, { message: 'which competition?' });
  }
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) {
    return reply(400, { message: 'when was it saved?' });
  }
  const timeMs = solveMs ?? 0;
  if (
    typeof timeMs !== 'number' ||
    !Number.isInteger(timeMs) ||
    timeMs < 0 ||
    timeMs > MAX_RUN_MS
  ) {
    return reply(400, { message: 'bad solving time' });
  }
  const started = await rpc<Ticket[]>(
    env,
    deps,
    'start_competition_entry',
    { p_id: competition, p_saved_at: new Date(savedAt).toISOString() },
    token
  );
  if (!started.ok) return reply(started.status, { message: started.message });
  const ticket = started.body[0];
  if (!ticket) return reply(400, { message: 'you can’t enter this competition' });
  if (ticket.format !== 'tryit_round') {
    return reply(400, { message: 'this competition isn’t a Try it round' });
  }
  const round = await rpc<{ challenge_id: string; target: number | string }[]>(
    env,
    deps,
    'competition_challenge',
    { p_id: competition },
    token
  );
  if (!round.ok) return reply(round.status, { message: round.message });
  const challenge = round.body[0]?.challenge_id;
  const target = Number(round.body[0]?.target);
  const file = challenge ? tryItFor(challenge) : null;
  if (!challenge || !file || !Number.isFinite(target)) {
    return reply(400, { message: 'this round’s challenge isn’t on the site' });
  }
  const result = checkRoundEntry(file, challenge, target, values);
  if (!result) return reply(400, { message: 'the machine’s settings can’t be read' });
  const program = JSON.stringify({
    format: 'robot-for-all-challenge',
    version: 1,
    challenge,
    values
  });
  const report = { tryit: true, challenge, target, value: result.value, score: result.score };
  const recorded = await rpc<{ entry: string; attempts: number; best: string }[]>(
    env,
    deps,
    'record_competition_entry',
    {
      p_ticket: ticket.ticket,
      p_world: challenge.replace(/_/g, '-'),
      p_program_hash: hashText(program),
      p_program: program,
      p_status: result.status,
      p_time_ms: timeMs,
      p_score: result.score,
      p_bumps: 0,
      p_distance: 0,
      p_report: report
    }
  );
  if (!recorded.ok) return reply(recorded.status, { message: recorded.message });
  const row = recorded.body[0];
  return reply(200, {
    entry: row?.entry,
    attempts: row?.attempts,
    best: row?.best === row?.entry,
    report
  });
}
