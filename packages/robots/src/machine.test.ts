// rfa_robot.py and microbit.py for the Pico and ESP32 versions of Mpho (NG-g2b4b) run in real
// Python against a stand-in `machine`, so we see exactly which GPIO pins they drive. The pins are
// checked against the boards' own controller profiles: none a board says to avoid.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOARD_MICROBIT_PY, MACHINE_PEN_DOWN_U16, MACHINE_PEN_UP_U16, rfaRobotPy } from './module';
import { buildProfile, type Profile, sensorPins } from './profile';

const content = join(import.meta.dirname, '../../../content');
const load = (path: string) => JSON.parse(readFileSync(join(content, path), 'utf8')) as unknown;
const pico = buildProfile(load('robots/l9110s-pico.json'));
const esp32 = buildProfile(load('robots/l9110s-esp32.json'));
type Step = [string, number, number];

function run(main: string, profile: Profile, reads: Record<number, number> = {}, loading = false) {
  const dir = mkdtempSync(join(tmpdir(), 'rfa-machine-'));
  writeFileSync(join(dir, 'rfa_robot.py'), rfaRobotPy(profile));
  writeFileSync(join(dir, 'microbit.py'), BOARD_MICROBIT_PY);
  const result = spawnSync(
    'python3',
    [join(import.meta.dirname, '../test-support/run-machine.py'), dir],
    {
      input: `import rfa_robot\nimport machine\n${loading ? '' : 'machine.TRACE.clear()\n'}${main}`,
      env: { ...process.env, MACHINE_SCENARIO: JSON.stringify({ reads }) },
      encoding: 'utf8'
    }
  );
  if (result.status !== 0) throw new Error(`Python failed:\n${result.stderr}`);
  return JSON.parse(result.stdout) as { trace: Step[]; results: unknown[] };
}

describe.each([
  ['pico', pico],
  ['esp32', esp32]
])('Mpho on the %s (NG-g2b4b)', (controller, profile) => {
  const motors = profile.motors as {
    left: { forward: number; backward: number };
    right: { forward: number; backward: number };
  };
  const sensors = sensorPins(profile);

  it('is a profile for that board, still a draft until a person tests it on a real robot', () => {
    expect(profile.controller).toBe(controller);
    expect(profile.status).toBe('draft');
    expect(profile.testedBy).toBeNull();
  });

  it('uses only pins the board has, none it says to avoid', () => {
    const board = load(`controllers/${controller}.json`) as {
      pins: { name: string; number: number }[];
      avoid: { pin: string }[];
    };
    const avoid = new Set(board.avoid.map((a) => a.pin));
    for (const n of [...profile.usedPins, ...profile.freePins]) {
      const pin = board.pins.find((p) => p.number === n);
      expect(pin, `GPIO ${n}`).toBeDefined();
      expect(avoid.has(pin?.name ?? ''), `${pin?.name} is on the avoid list`).toBe(false);
    }
  });

  it('sets every motor pin to 1 kHz PWM, stopped, when it loads', () => {
    const trace = run('', profile, {}, true).trace;
    for (const n of [
      motors.left.forward,
      motors.left.backward,
      motors.right.forward,
      motors.right.backward
    ]) {
      expect(trace).toContainEqual(['freq', n, 1000]);
      expect(trace).toContainEqual(['duty', n, 0]);
    }
  });

  it('drives a motor forward with speed on its forward pin, the other pin off', () => {
    expect(run('rfa_robot.motor("left", 60)', profile).trace).toEqual([
      ['duty', motors.left.backward, 0],
      ['duty', motors.left.forward, 39321]
    ]);
  });

  it('drives backward on the other pin, clamps the speed, and stops both motors', () => {
    expect(run('rfa_robot.motor("right", -250)', profile).trace).toEqual([
      ['duty', motors.right.forward, 0],
      ['duty', motors.right.backward, 65535]
    ]);
    expect(run('rfa_robot.stop()', profile).trace).toEqual([
      ['duty', motors.left.backward, 0],
      ['duty', motors.left.forward, 0],
      ['duty', motors.right.backward, 0],
      ['duty', motors.right.forward, 0]
    ]);
  });

  it('reads the line sensors and whiskers on their free pins', () => {
    const r = run(
      'RESULTS.extend([rfa_robot.line("left"), rfa_robot.line("right"), rfa_robot.whisker("left"), rfa_robot.whisker("right")])',
      profile,
      { [sensors.lineLeft ?? -1]: 1, [sensors.whiskerRight ?? -1]: 1 }
    );
    expect(r.results).toEqual([true, false, false, true]);
  });

  it('moves the pen servo at 50 Hz, down and up as on the micro:bit', () => {
    const pen = sensors.pen ?? -1;
    expect(run('rfa_robot.pen(True)\nrfa_robot.pen(False)', profile).trace).toEqual([
      ['freq', pen, 50],
      ['duty', pen, MACHINE_PEN_DOWN_U16],
      ['duty', pen, MACHINE_PEN_UP_U16]
    ]);
  });

  it('runs a level program unchanged: from microbit import *, sleep and the robot calls', () => {
    const r = run(
      'from microbit import *\nrfa_robot.motor("left", 100)\nsleep(1500)\nrfa_robot.stop()\nRESULTS.append(running_time())',
      profile
    );
    expect(r.trace).toContainEqual(['sleep', 1500, 0]);
    expect(r.results).toEqual([4321]);
  });
});
