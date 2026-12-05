// The headless rerun with the real simulator firmware (CPT-2b). The firmware is built, not
// committed (scripts/build-simulator.sh); without it these tests are skipped, unless
// RFA_REQUIRE_FIRMWARE is set, as CI does once it has built the on-screen micro:bit.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SIMULATOR_RFA_ROBOT_PY } from '../../robots/src/index';
import { buildWorld } from '../../sim/src/index';
import { checkEntry, packCalls, unpackCalls } from './check';
import { compareCalls } from './compare';
import type { RunInput } from './inputs';
import { type Firmware, rerunProgram } from './rerun';

const root = join(import.meta.dirname, '../../..');
const sim = JSON.parse(readFileSync(join(root, 'apps/web/simulator.json'), 'utf8')) as {
  upstream: string;
  build: string;
};
const dir = join(root, 'apps/web/public/simulator', `${sim.upstream}-${sim.build}`, 'build');
const built = existsSync(join(dir, 'firmware.mjs'));
if (!built && process.env['RFA_REQUIRE_FIRMWARE']) {
  throw new Error(`the simulator firmware isn't built in ${dir}`);
}

async function firmware(): Promise<Firmware> {
  const mod = (await import(pathToFileURL(join(dir, 'firmware.mjs')).href)) as {
    default: Firmware['createModule'];
  };
  const wasm = await WebAssembly.compile(readFileSync(join(dir, 'firmware.wasm')));
  return { createModule: mod.default, wasm };
}

const world = buildWorld(
  JSON.parse(readFileSync(join(root, 'content/worlds/open-floor.json'), 'utf8')) as unknown
);
const files = (main: string) => ({ 'main.py': main, 'rfa_robot.py': SIMULATOR_RFA_ROBOT_PY });

describe.skipIf(!built)('rerun with the simulator firmware', () => {
  it('keeps each robot call with the step it came before, on the virtual clock', async () => {
    const r = await rerunProgram(await firmware(), {
      world,
      files: files(
        'import rfa_robot\nfrom microbit import sleep\nrfa_robot.motor("left", 80)\n' +
          'sleep(1000)\nrfa_robot.motor("left", -50)\nsleep(500)\nrfa_robot.stop()\n'
      ),
      seed: 1,
      endMs: 3000,
      oneMotor: true
    });
    expect(r.outcome).toBe('ran');
    if (r.outcome !== 'ran') return;
    expect(r.calls.map((c) => [c.call, c.value])).toEqual([
      ['motor_left', 80],
      ['motor_left', -50],
      ['stop', 0]
    ]);
    // 1000 ms and 1500 ms after the start, give or take a step.
    expect(Math.abs((r.calls[1]?.step ?? 0) - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs((r.calls[2]?.step ?? 0) - 75)).toBeLessThanOrEqual(1);
    expect(r.endMs).toBe(3000);
  });

  it('plays back the learner pressing button A', async () => {
    const program =
      'import rfa_robot\nfrom microbit import button_a, sleep\n' +
      'while not button_a.is_pressed():\n    sleep(20)\nrfa_robot.motor("left", 100)\n' +
      'sleep(200)\nif button_a.was_pressed():\n    rfa_robot.stop()\n';
    const inputs: RunInput[] = [
      [2000, 'buttonA', 1],
      [2100, 'buttonA', 0]
    ];
    const r = await rerunProgram(await firmware(), {
      world,
      files: files(program),
      seed: 1,
      endMs: 4000,
      oneMotor: true,
      inputs
    });
    expect(r.outcome).toBe('ran');
    if (r.outcome !== 'ran') return;
    expect(r.calls.map((c) => c.call)).toEqual(['motor_left', 'stop']);
    expect(Math.abs((r.calls[0]?.step ?? 0) - 100)).toBeLessThanOrEqual(2);
  });

  it('gives the same random numbers for the same seed', async () => {
    const program =
      'import rfa_robot, random\nfrom microbit import sleep\nfor i in range(5):\n' +
      '    rfa_robot.motor("left", random.randint(-100, 100))\n    sleep(100)\n';
    const run = async (seed: number) => {
      const r = await rerunProgram(await firmware(), {
        world,
        files: files(program),
        seed,
        endMs: 1000,
        oneMotor: true
      });
      return r.outcome === 'ran' ? r.calls : [];
    };
    const a = await run(42);
    expect(a).toHaveLength(5);
    expect(compareCalls(a, await run(42)).result).toBe('match');
    expect((await run(43)).map((c) => c.value)).not.toEqual(a.map((c) => c.value));
  });

  it('gives up on a program that never waits, past the clock-move limit', async () => {
    const r = await rerunProgram(await firmware(), {
      world,
      files: files('x = 0\nwhile True:\n    x += 1\n'),
      seed: 1,
      endMs: 600_000,
      oneMotor: true,
      maxClockMoves: 2000
    });
    expect(r).toEqual({ outcome: 'not_rerun', why: 'limit' });
  });

  it('says so when the program stops with an error', async () => {
    const r = await rerunProgram(await firmware(), {
      world,
      files: files('import rfa_robot\nrfa_robot.motor("left", 50)\nundefined_name()\n'),
      seed: 1,
      endMs: 2000,
      oneMotor: true
    });
    // MicroPython prints the error and the program ends; the run goes on to its end.
    expect(r.outcome).toBe('ran');
    if (r.outcome === 'ran') expect(r.calls.map((c) => c.call)).toEqual(['motor_left']);
  });

  it('checks an entry: a match, and a mismatch naming the first difference', async () => {
    const program =
      'import rfa_robot\nfrom microbit import sleep\nrfa_robot.motor("left", 80)\n' +
      'sleep(1000)\nrfa_robot.stop()\n';
    const base = {
      world,
      program,
      inputs: [],
      seed: 1,
      endMs: 2000,
      tolerance: { share: 0.05, ms: 100 }
    };
    const calls = unpackCalls(
      packCalls([
        { step: 0, call: 'motor_left', value: 80 },
        { step: 50, call: 'stop', value: 0 }
      ])
    );
    expect(calls).not.toBeNull();
    const fw = await firmware();
    expect(await checkEntry(fw, { ...base, calls: calls ?? [] })).toEqual({
      result: 'match',
      detail: { calls: 2 }
    });
    // Calls written by hand: the stop came far earlier than the program makes it.
    expect(
      await checkEntry(fw, {
        ...base,
        calls: [
          { step: 0, call: 'motor_left', value: 80 },
          { step: 20, call: 'stop', value: 0 }
        ]
      })
    ).toMatchObject({ result: 'mismatch', detail: { at: 1, why: 'time' } });
    expect(
      await checkEntry(fw, {
        ...base,
        program: 'while True:\n    pass\n',
        calls: [],
        maxClockMoves: 100
      })
    ).toEqual({ result: 'not_rerun', detail: { why: 'limit' } });
  });
});
