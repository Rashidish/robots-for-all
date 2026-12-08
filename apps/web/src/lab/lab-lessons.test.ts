// The lab lessons' starting circuits (electronics lab EL-e2): each starts with its challenge not
// yet met, and the fix the lesson teaches meets every check.
import { describe, expect, it } from 'vitest';
import type { Circuit, Part, Wire } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { circuitFileProblems } from './circuits';
import { type GoalCheck, goalMet } from './goal';

const files = import.meta.glob<{ id: string; circuit: Circuit; goal?: GoalCheck[] }>(
  '../../../../content/circuits/lab-*.json',
  { eager: true, import: 'default' }
);
const file = (id: string) => {
  const f = Object.values(files).find((x) => x.id === id);
  if (!f?.goal) throw new Error(`no circuit ${id} with a goal`);
  return f as { id: string; circuit: Circuit; goal: GoalCheck[] };
};
const change = (c: Circuit, parts: Part[], wires: Wire[], drop: string[] = []): Circuit => ({
  parts: [...c.parts.filter((p) => !drop.includes(p.id)), ...parts],
  wires: [...c.wires.filter((w) => !drop.includes(w.id)), ...wires]
});

// The fix each lesson teaches.
const FIXES: Record<string, (c: Circuit) => Circuit> = {
  // Move the LED along and put a 220 Ω resistor in line.
  'lab-first-light': (c) =>
    change(
      c,
      [{ id: 'r1', kind: 'resistor', at: { a: 'c3', b: 'c6' }, props: { ohms: 220 } }],
      [{ id: 'w3', from: '+t3', to: 'a3' }],
      ['w1']
    ),
  // A push button between the battery and the buzzer.
  'lab-doorbell': (c) =>
    change(
      c,
      [{ id: 'b1', kind: 'button', at: { a: 'c3', b: 'c5' } }],
      [{ id: 'w3', from: '+t3', to: 'a3' }],
      ['w1']
    ),
  // A second LED with its own resistor (in parallel).
  'lab-two-lights': (c) =>
    change(
      c,
      [
        { id: 'r2', kind: 'resistor', at: { a: 'c10', b: 'c13' }, props: { ohms: 220 } },
        { id: 'led2', kind: 'led', at: { anode: 'd13', cathode: 'd14' }, props: { colour: 'red' } }
      ],
      [
        { id: 'w3', from: '+t10', to: 'a10' },
        { id: 'w4', from: 'a14', to: '-t14' }
      ]
    ),
  // A switch between the battery and the motor.
  'lab-fan': (c) =>
    change(
      c,
      [{ id: 's1', kind: 'switch', at: { a: 'c3', b: 'c5' }, props: { on: true } }],
      [{ id: 'w3', from: '+t3', to: 'a3' }],
      ['w1']
    ),
  // The light sensor in place of the resistor.
  'lab-light-sensor': (c) =>
    change(
      c,
      [{ id: 'ldr1', kind: 'ldr', at: { a: 'c3', b: 'c6' }, props: { level: 0.8 } }],
      [],
      ['r1']
    )
};

describe('lab lesson circuits (electronics lab EL-e2)', () => {
  for (const [id, fix] of Object.entries(FIXES)) {
    it(`${id}: not met at the start, met after the fix`, () => {
      const f = file(id);
      expect(circuitFileProblems(`${id}.json`, f)).toEqual([]);
      expect(goalMet(f.circuit, f.goal).every(Boolean)).toBe(false);
      const fixed = fix(f.circuit);
      expect(solve(fixed).problems).toEqual([]);
      expect(goalMet(fixed, f.goal)).toEqual(f.goal.map(() => true));
    });
  }

  it('the LED with no resistor burns out, and the doorbell and fan never stop', () => {
    expect(solve(file('lab-first-light').circuit).problems.map((p) => p.key)).toEqual([
      'circuit_led_burnt'
    ]);
    expect(solve(file('lab-doorbell').circuit).parts['z1']?.level).toBe(1);
    expect(Math.abs(solve(file('lab-fan').circuit).parts['m1']?.level ?? 0)).toBeGreaterThan(0.5);
  });
});
