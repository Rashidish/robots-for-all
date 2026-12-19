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
  type AiProgramModel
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
