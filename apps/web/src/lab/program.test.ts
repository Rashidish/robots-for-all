import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { STORAGE_KEY } from '../code/storage';
import {
  editorProgram,
  labPrograms,
  openInEditor,
  pinInputs,
  pinLevel,
  pinName,
  programFiles,
  withOutputs
} from './program';

const storage = (value: unknown) => ({
  getItem: (key: string) => (key === STORAGE_KEY ? JSON.stringify(value) : null)
});

describe('the micro:bit in the lab (EL-7)', () => {
  it('lists the programs saved in the code editor, newest first', () => {
    const list = labPrograms(
      storage({
        current: 'a',
        programs: {
          a: { id: 'a', name: 'Old', updated: 1, workspace: {} },
          b: { id: 'b', name: 'Blink', updated: 5, workspace: {}, python: 'pin0.write_digital(1)' }
        }
      })
    );
    expect(list.map((p) => p.name)).toEqual(['Blink', 'Old']);
    expect(labPrograms(storage('broken'))).toEqual([]);
    expect(labPrograms(undefined)).toEqual([]);
  });

  it('turns a typed program into its files', () => {
    const files = programFiles({
      id: 'b',
      name: 'Blink',
      updated: 1,
      workspace: {},
      python: 'from microbit import *\npin0.write_digital(1)\n'
    });
    expect(files?.['main.py']).toContain('pin0.write_digital(1)');
  });

  it('reads pin outputs as on or off', () => {
    expect(pinLevel(1, false)).toBe(1);
    expect(pinLevel(0, false)).toBe(0);
    expect(pinLevel(1023, true)).toBe(1);
    expect(pinLevel(200, true)).toBe(0);
    expect(pinName(0)).toBe('P0');
    expect(pinName(2)).toBe('P2');
    expect(pinName(8)).toBeNull();
  });

  it('lights an LED from P0 when the program sets it, through a resistor to GND', () => {
    const c: Circuit = {
      parts: [
        {
          id: 'mb1',
          kind: 'microbit',
          at: { '3V': 'a1', GND: 'a2', P0: 'a3', P1: 'a4', P2: 'a5' }
        },
        { id: 'r1', kind: 'resistor', at: { a: 'e3', b: 'e10' }, props: { ohms: 220 } },
        { id: 'led1', kind: 'led', at: { anode: 'a10', cathode: 'a11' }, props: { colour: 'red' } }
      ],
      wires: [{ id: 'w1', from: 'e11', to: 'e2' }]
    };
    expect(solve(withOutputs(c, {})).parts['led1']?.level ?? 0).toBe(0);
    expect(solve(withOutputs(c, { P0: 1 })).parts['led1']?.level ?? 0).toBeGreaterThan(0.05);
    expect(solve(withOutputs(c, { P0: 0 })).parts['led1']?.level ?? 0).toBe(0);
    // The circuit itself is left as it was.
    expect(c.parts[0]?.props).toBeUndefined();
  });
});

describe('the micro:bit reads the circuit (EL-c3b)', () => {
  // A potentiometer from 3V to GND with its wiper on P1, and a push button from 3V to P2.
  const c: Circuit = {
    parts: [
      { id: 'mb1', kind: 'microbit', at: { '3V': 'a1', GND: 'a2', P0: 'a3', P1: 'a4', P2: 'a5' } },
      {
        id: 'pot1',
        kind: 'potentiometer',
        at: { a: 'g1', w: 'g4', b: 'g2' },
        props: { ohms: 10_000, level: 0.5 }
      },
      { id: 'btn1', kind: 'button', at: { a: 'h1', b: 'h5' }, props: { on: false } },
      // A pull-down, as on a real board: without it an open button leaves P2 floating.
      { id: 'r1', kind: 'resistor', at: { a: 'i2', b: 'i5' }, props: { ohms: 10_000 } }
    ],
    wires: [
      { id: 'w1', from: 'e1', to: 'f1' },
      { id: 'w2', from: 'e2', to: 'f2' },
      { id: 'w3', from: 'e4', to: 'f4' },
      { id: 'w4', from: 'e5', to: 'f5' }
    ]
  };

  it('gives each input pin its voltage, high or low and 0 to 1023', () => {
    const inputs = pinInputs(c, solve(c), {});
    const p1 = inputs.find((q) => q.pin === 1);
    const p2 = inputs.find((q) => q.pin === 2);
    expect(p1?.analog).toBeGreaterThan(400);
    expect(p1?.analog).toBeLessThan(620);
    expect(p2).toEqual({ pin: 2, digital: 0, analog: 0 });
    const pressed: Circuit = {
      ...c,
      parts: c.parts.map((p) => (p.id === 'btn1' ? { ...p, props: { on: true } } : p))
    };
    const q2 = pinInputs(pressed, solve(pressed), {}).find((q) => q.pin === 2);
    expect(q2?.digital).toBe(1);
    expect(q2?.analog).toBeGreaterThan(1000);
  });

  it('reads a distance sensor on P0: the nearer the hand, the higher read_analog (EL-28)', () => {
    const sensor = (level: number): Circuit => ({
      parts: [
        {
          id: 'mb1',
          kind: 'microbit',
          at: { '3V': 'a1', GND: 'a2', P0: 'a3', P1: 'a4', P2: 'a5' }
        },
        { id: 'ds1', kind: 'distance', at: { VCC: 'g1', GND: 'g2', OUT: 'g3' }, props: { level } }
      ],
      wires: [
        { id: 'w1', from: 'e1', to: 'f1' },
        { id: 'w2', from: 'e2', to: 'f2' },
        { id: 'w3', from: 'e3', to: 'f3' }
      ]
    });
    const p0 = (level: number) =>
      pinInputs(sensor(level), solve(sensor(level)), {}).find((q) => q.pin === 0)?.analog ?? 0;
    expect(p0(0)).toBeLessThan(150);
    expect(p0(1)).toBeGreaterThan(850);
    expect(p0(0.5)).toBeGreaterThan(p0(0.25));
  });

  it('leaves out the pins the program set, and circuits with no micro:bit', () => {
    expect(pinInputs(c, solve(c), { P0: 1 }).map((q) => q.pin)).toEqual([1, 2]);
    expect(pinInputs({ parts: [], wires: [] }, solve({ parts: [], wires: [] }), {})).toEqual([]);
  });
});

describe('the code panel (EL-27)', () => {
  const memory = (data: Record<string, string> = {}) => ({
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    data
  });
  const prog = (id: string) => ({ id, name: id, updated: 1, workspace: {} });
  it('opens the chosen program in the editor, and Start runs the one the editor has open', () => {
    const s = memory({
      [STORAGE_KEY]: JSON.stringify({ current: 'a', programs: { a: prog('a'), b: prog('b') } })
    });
    expect(editorProgram(s)).toBe('a');
    expect(openInEditor(s, 'b')).toBe(true);
    expect(editorProgram(s)).toBe('b');
    expect(Object.keys(JSON.parse(s.data[STORAGE_KEY] ?? '{}').programs)).toEqual(['a', 'b']);
    expect(openInEditor(s, 'gone')).toBe(false);
    expect(editorProgram(s)).toBe('b');
  });
  it('nothing open when the editor has no programs yet', () => {
    expect(editorProgram(memory())).toBeNull();
    expect(openInEditor(memory(), 'a')).toBe(false);
    expect(
      editorProgram(memory({ [STORAGE_KEY]: JSON.stringify({ current: 'x', programs: {} }) }))
    ).toBeNull();
  });
});
