import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { STORAGE_KEY } from '../code/storage';
import { labPrograms, pinLevel, pinName, programFiles, withOutputs } from './program';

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
