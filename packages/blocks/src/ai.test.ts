import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AI_PY,
  aiGuess,
  motionFeatures,
  MOTION_WINDOW,
  parseAiModel,
  readSensorLines,
  sensorFeatures,
  type AiProgramModel,
  type Reading
} from './ai';
import { parseProgram, ProgramError, type Program } from './program';
import { filesFor, toPython } from './python';

// Two moves: lying still (z = -1 g, no wobble) and shaking (big wobble on x).
const MODEL: AiProgramModel = {
  kind: 'movement',
  classes: [
    { id: 'c1', name: 'still', picture: 'ASLEEP' },
    { id: 'c2', name: 'shake', picture: 'SURPRISED' }
  ],
  mean: [0, 0, -1, 0.5, 0.05, 0.05],
  scale: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
  centres: [
    [0, 0, 0, -5, 0, 0],
    [0, 0, 0, 5, 0, 0]
  ],
  spread: 1
};

const program = (ai?: AiProgramModel): Program =>
  ({
    version: 1,
    handlers: [
      {
        type: 'x_ai_when_sees',
        class: 'c1',
        body: [{ type: 'show_icon', icon: 'ASLEEP' }]
      },
      {
        type: 'x_ai_when_sees',
        class: 'c2',
        body: [{ type: 'show_icon', icon: 'SURPRISED' }]
      },
      { type: 'on_start', body: [{ type: 'x_ai_sure_enough', percent: 80 }] }
    ],
    ...(ai ? { ai } : {})
  }) as unknown as Program;

describe('AI models in programs (AI-4)', () => {
  it('checks a model from a file and keeps only what a guess needs', () => {
    expect(parseAiModel(JSON.parse(JSON.stringify(MODEL)))).toEqual(MODEL);
    expect(() => parseAiModel({ ...MODEL, samples: [5, 5] })).toThrow(/unknown field/);
    expect(() => parseAiModel({ ...MODEL, kind: 'mind-reading' })).toThrow(/kind/);
    expect(() =>
      parseAiModel({
        ...MODEL,
        classes: [{ id: 'c1', name: 'x"); import os #', picture: 'HAPPY' }]
      })
    ).toThrow();
    expect(() =>
      parseAiModel({
        ...MODEL,
        classes: [MODEL.classes[0], { id: 'c2', name: 'a"b', picture: 'HAPPY' }]
      })
    ).toThrow(/names/);
    expect(() => parseAiModel({ ...MODEL, scale: [0, 1, 1, 1, 1, 1] })).toThrow(/numbers/);
    expect(() => parseAiModel({ ...MODEL, centres: [[1], [2]] })).toThrow(/numbers/);
    expect(() => parseAiModel({ ...MODEL, spread: Number.NaN })).toThrow(/numbers/);
  });

  it('travels inside a program, checked like the rest of it', () => {
    const p = program(MODEL);
    expect(parseProgram(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(() => parseProgram({ ...p, ai: { ...MODEL, kind: 'x' } })).toThrow(ProgramError);
  });

  it('turns a movement into six numbers', () => {
    const still = Array.from({ length: MOTION_WINDOW }, () => [0, 0, -1000] as const);
    expect(motionFeatures(still)).toEqual([0, 0, -1, 0, 0, 0]);
    const shake = Array.from({ length: 4 }, (_, i) => [i % 2 ? 1000 : -1000, 0, 0] as const);
    expect(motionFeatures(shake)).toEqual([0, 0, 0, 1, 0, 0]);
  });

  it('guesses like the trainer does', () => {
    const still = motionFeatures(Array.from({ length: 25 }, () => [0, 0, -1000] as const));
    expect(aiGuess(MODEL, still)).toEqual({ index: 0, sure: 99 });
    // Halfway between: about 50-50, so below *sure enough* nothing is chosen.
    expect(aiGuess(MODEL, [0, 0, -1, 0.5, 0.05, 0.05]).index).toBe(-1);
  });

  it('writes the model into main.py and adds rfa_ai.py', () => {
    const py = toPython(program(MODEL));
    expect(py).toContain('import rfa_ai\n');
    expect(py).toContain('rfa_ai.setup("movement", ["still", "shake"], [0, 0, -1, 0.5');
    expect(py).toContain('rfa_ai.set_sure(80)');
    expect(Object.keys(filesFor(py))).toEqual(['main.py', 'rfa_ai.py']);
    // Without a model the blocks still run; the AI just never sees anything.
    expect(toPython(program())).not.toContain('rfa_ai.setup');
  });

  it('runs on the micro:bit: lying still, it sees *still* once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rfa-ai-'));
    writeFileSync(join(dir, 'rfa_ai.py'), AI_PY);
    const script = fileURLToPath(new URL('../test-support/run_stub.py', import.meta.url));
    const result = spawnSync('python3', [script], {
      input: toPython(program(MODEL)),
      env: {
        ...process.env,
        PYTHONPATH: dir,
        MICROBIT_SCENARIO: JSON.stringify({ limit_ms: 2000, z: -1000 })
      },
      encoding: 'utf8'
    });
    expect(result.status, result.stderr).toBe(0);
    const { trace } = JSON.parse(result.stdout) as { trace: (string | number)[][] };
    const shown = trace.filter((t) => t[0] === 'show');
    expect(shown).toEqual([['show', 'ASLEEP']]);
    // Not before half a second of readings.
    const before = trace.slice(
      0,
      trace.findIndex((t) => t[0] === 'show')
    );
    const waited = before.filter((t) => t[0] === 'sleep').reduce((a, t) => a + Number(t[1]), 0);
    expect(waited).toBeGreaterThanOrEqual((MOTION_WINDOW - 1) * 20);
  });
});

function runStub(source: string, scenario: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'rfa-ai-'));
  writeFileSync(join(dir, 'rfa_ai.py'), AI_PY);
  const script = fileURLToPath(new URL('../test-support/run_stub.py', import.meta.url));
  const result = spawnSync('python3', [script], {
    input: source,
    env: { ...process.env, PYTHONPATH: dir, MICROBIT_SCENARIO: JSON.stringify(scenario) },
    encoding: 'utf8'
  });
  expect(result.status, result.stderr).toBe(0);
  const lines = result.stdout.trim().split('\n');
  const { trace } = JSON.parse(lines.pop() ?? '{}') as { trace: (string | number)[][] };
  return { trace, printed: lines };
}

// Day or night (AI-10): light on its own tells them apart.
const SENSORS: AiProgramModel = {
  kind: 'sensors',
  classes: [
    { id: 'c1', name: 'day', picture: 'HAPPY' },
    { id: 'c2', name: 'night', picture: 'ASLEEP' }
  ],
  mean: [0.5, 0.5, 0, 0.5, 0, 0],
  scale: [0.1, 1, 1, 1, 1, 1],
  centres: [
    [4, 0, 0, 0, 0, 0],
    [-4, 0, 0, 0, 0, 0]
  ],
  spread: 1
};

describe('sensors from the micro:bit (AI-7, AI-10)', () => {
  it('reads the sender lines as they arrive in pieces', () => {
    const a = readSensorLines('', 'hello\nrfa:1,2,-1000,200,21,30,50000,1,0\nrfa:3,4');
    expect(a.readings).toEqual([[1, 2, -1000, 200, 21, 30, 50000, 1, 0]]);
    const b = readSensorLines(a.rest, ',5,6,7,8,9,0,1\r\nrfa:bad\n');
    expect(b.readings).toEqual([[3, 4, 5, 6, 7, 8, 9, 0, 1]]);
    expect(readSensorLines('', 'x'.repeat(300)).rest).toBe('');
  });

  it('reads the I2C addresses the sender lists once (IR-8c2)', () => {
    expect(readSensorLines('', 'rfa-i2c:25,64,112\n').chips).toEqual([25, 64, 112]);
    expect(readSensorLines('', 'rfa-i2c:\n').chips).toEqual([]);
    // Reserved addresses are left out; a bad line is ignored.
    expect(readSensorLines('', 'rfa-i2c:3,64,127\n').chips).toEqual([64]);
    expect(readSensorLines('', 'rfa-i2c:sixty\n').chips).toBeUndefined();
    expect(readSensorLines('', 'rfa:1,2,3,4,5,6,7,8,9\n').chips).toBeUndefined();
  });

  it('turns half a second of readings into six numbers', () => {
    const r: Reading = [0, 0, -1000, 255, 20, 51, 50000, 1, 0];
    const f = sensorFeatures([r, r]);
    expect(f).toEqual([1, 0.5, 0.2, 0.5, 1, 0]);
  });

  it('runs a sensors model on the micro:bit: in the dark it sees night', () => {
    const p = { ...program(SENSORS), ai: SENSORS };
    p.handlers = [
      { type: 'x_ai_when_sees', class: 'c1', body: [{ type: 'show_icon', icon: 'HAPPY' }] },
      { type: 'x_ai_when_sees', class: 'c2', body: [{ type: 'show_icon', icon: 'ASLEEP' }] }
    ] as unknown as Program['handlers'];
    const { trace } = runStub(toPython(p), { limit_ms: 2000, light: 5 });
    expect(trace.filter((t) => t[0] === 'show')).toEqual([['show', 'ASLEEP']]);
  });

  it('the sender block prints one reading per line', () => {
    const sender = {
      version: 1,
      handlers: [
        {
          type: 'forever',
          body: [
            { type: 'x_ai_send_readings' },
            { type: 'pause', ms: { type: 'number', value: 20 } }
          ]
        }
      ]
    } as unknown as Program;
    const { printed } = runStub(toPython(sender), {
      limit_ms: 100,
      light: 40,
      sound: 9,
      i2c: [25, 64]
    });
    expect(printed.length).toBeGreaterThan(2);
    // The I2C addresses come once, first (IR-8c2).
    expect(printed.filter((l) => l.startsWith('rfa-i2c:'))).toEqual(['rfa-i2c:25,64']);
    expect(readSensorLines('', `${printed.join('\n')}\n`).chips).toEqual([25, 64]);
    expect(readSensorLines('', `${printed.join('\n')}\n`).readings[0]).toEqual([
      0, 0, -1024, 40, 21, 9, 50000, 0, 0
    ]);
  });

  it('a drawing model listens to the phone (AI-14): it shows what the phone sees', () => {
    const drawing: AiProgramModel = { ...MODEL, kind: 'drawing' };
    const { trace } = runStub(toPython(program(drawing)), {
      limit_ms: 500,
      uart: 'noise\nai:1,40\nai:1,95\nai:x,1\n'
    });
    // Not sure enough at 40%; at 95% it sees shake (group 2), once.
    expect(trace.filter((t) => t[0] === 'show')).toEqual([['show', 'SURPRISED']]);
  });
});
