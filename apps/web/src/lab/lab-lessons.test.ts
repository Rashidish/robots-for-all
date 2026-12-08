// The lab lessons' starting circuits (electronics lab EL-e2, EL-e3): each starts with its challenge not
// yet met, and the fix the lesson teaches meets every check.
import { describe, expect, it } from 'vitest';
import type { Circuit, Part, Wire } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { circuitFileProblems } from './circuits';
import { type GoalCheck, goalMet } from './goal';
import { type Outputs, pinInputs, withOutputs } from './program';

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

// Grades 7–9 (EL-e3): the micro:bit drives the circuit, so each check is met only with the
// starter program running (its pins as the program sets them) and the fix the lesson teaches.
const press = (c: Circuit, id: string, props: Record<string, unknown>): Circuit => ({
  ...c,
  parts: c.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, ...props } } : p))
});
// `before`: what the program sets at the start, when it reads the circuit before the fix.
const MICROBIT_FIXES: Record<
  string,
  { fix: (c: Circuit) => Circuit; outputs: Outputs; before?: Outputs }
> = {
  // A 220 Ω resistor between P0 and the LED.
  'lab-microbit-led': {
    fix: (c) => change(c, [res('r1', 'c3', 'c10')], [], ['w1']),
    outputs: { P0: 1 }
  },
  // The yellow LED turned round, and a green LED with its resistor on P2.
  'lab-traffic-light': {
    fix: (c) =>
      change(
        c,
        [
          {
            id: 'led2',
            kind: 'led',
            at: { anode: 'd14', cathode: 'd15' },
            props: { colour: 'yellow' }
          },
          res('r3', 'c5', 'c18'),
          {
            id: 'led3',
            kind: 'led',
            at: { anode: 'd18', cathode: 'd19' },
            props: { colour: 'green' }
          }
        ],
        [{ id: 'w4', from: 'e19', to: '-t19' }],
        ['led2']
      ),
    outputs: { P0: 0, P1: 1, P2: 0 }
  },
  // The button's other leg to P1, and a 10 kΩ pull-down from P1 to GND; pressed, P0 goes on.
  'lab-button-input': {
    fix: (c) =>
      press(
        change(
          c,
          [{ id: 'r2', kind: 'resistor', at: { a: 'i4', b: 'i2' }, props: { ohms: 10_000 } }],
          [
            { id: 'w3', from: 'e4', to: 'f4' },
            { id: 'w4', from: 'd2', to: 'f2' }
          ]
        ),
        'btn1',
        { on: true }
      ),
    outputs: { P0: 1 },
    // P1 isn't joined to the button yet, so it reads 0 and the LED stays off.
    before: { P0: 0 }
  },
  // A 10 kΩ resistor from P1 to GND makes a voltage divider; in the dark, P0 goes on.
  'lab-light-meter': {
    fix: (c) =>
      change(
        c,
        [{ id: 'r2', kind: 'resistor', at: { a: 'i4', b: 'i2' }, props: { ohms: 10_000 } }],
        [{ id: 'w4', from: 'd2', to: 'f2' }]
      ),
    outputs: { P0: 1 },
    // P1 reads 3 V even in the dark, so the program keeps the LED off.
    before: { P0: 0 }
  },
  // The motor moves to the motor driver: P0 to IN1, P1 to IN2, the battery pack on VM.
  'lab-motor-driver': {
    fix: (c) =>
      change(
        c,
        [
          {
            id: 'd1',
            kind: 'motor-driver',
            at: { IN1: 'g10', IN2: 'g11', VM: 'g12', GND: 'g13', OUT1: 'g14', OUT2: 'g15' }
          },
          { id: 'bat1', kind: 'battery', at: { '+': '+t25', '-': '-t25' }, props: { volts: 4.5 } },
          { id: 'm1', kind: 'motor', at: { a: 'j14', b: 'j15' } }
        ],
        [
          { id: 'w1', from: 'e3', to: 'f10' },
          { id: 'w2', from: 'e4', to: 'f11' },
          { id: 'w3', from: 'f12', to: '+t12' },
          { id: 'w4', from: 'f13', to: '-t13' },
          { id: 'w5', from: 'e2', to: '-t2' }
        ],
        ['m1', 'w1', 'w2']
      ),
    outputs: { P0: 1, P1: 0 }
  }
};
function res(id: string, a: string, b: string): Part {
  return { id, kind: 'resistor', at: { a, b }, props: { ohms: 220 } };
}

describe('lab lesson circuits with the micro:bit (electronics lab EL-e3)', () => {
  for (const [id, { fix, outputs, before }] of Object.entries(MICROBIT_FIXES)) {
    it(`${id}: not met at the start, met with the fix and the program running`, () => {
      const f = file(id);
      expect(circuitFileProblems(`${id}.json`, f)).toEqual([]);
      expect(goalMet(f.circuit, f.goal).every(Boolean)).toBe(false);
      expect(goalMet(withOutputs(f.circuit, before ?? outputs), f.goal).every(Boolean)).toBe(false);
      const fixed = withOutputs(fix(f.circuit), outputs);
      expect(solve(fixed).problems).toEqual([]);
      expect(goalMet(fixed, f.goal)).toEqual(f.goal.map(() => true));
    });
  }

  it('a pin straight to an LED or a motor is overloaded', () => {
    for (const id of ['lab-microbit-led', 'lab-motor-driver']) {
      const c = withOutputs(file(id).circuit, { P0: 1 });
      expect(solve(c).problems.map((p) => p.key)).toContain('circuit_pin_overload');
    }
  });

  it('the button reads 1 on P1 only while pressed, once it has its pull-down', () => {
    const fixed = MICROBIT_FIXES['lab-button-input']?.fix(file('lab-button-input').circuit);
    if (!fixed) throw new Error('no fix');
    const read = (c: Circuit) => pinInputs(c, solve(c), { P0: 0 }).find((q) => q.pin === 1);
    expect(read(fixed)?.digital).toBe(1);
    expect(read(press(fixed, 'btn1', { on: false }))?.digital).toBe(0);
  });

  it('the light meter reads low in the dark and high in bright light only with the divider', () => {
    const start = file('lab-light-meter').circuit;
    const fixed = MICROBIT_FIXES['lab-light-meter']?.fix(start);
    if (!fixed) throw new Error('no fix');
    const read = (c: Circuit, level: number) => {
      const lit = press(c, 'ldr1', { level });
      return pinInputs(lit, solve(lit), { P0: 0 }).find((q) => q.pin === 1)?.analog ?? -1;
    };
    // Without the resistor to GND no current flows, so P1 sits at 3 V even in the dark.
    expect(read(start, 0)).toBeGreaterThan(1000);
    expect(read(fixed, 0)).toBeLessThan(300);
    expect(read(fixed, 1)).toBeGreaterThan(700);
  });
});
