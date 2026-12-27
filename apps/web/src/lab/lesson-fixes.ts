// The fix each Grades 4–6 lab lesson teaches (electronics lab EL-e2): its starting circuit with the
// fix made. The lessons' tests check that each fix meets the circuit's goal, and the lab Nuggets'
// tests (nuggets NG-i1) use the same fixes as their reference answers.
import type { Circuit, Part, Wire } from '../../../../packages/circuit/src/model';

export const change = (c: Circuit, parts: Part[], wires: Wire[], drop: string[] = []): Circuit => ({
  parts: [...c.parts.filter((p) => !drop.includes(p.id)), ...parts],
  wires: [...c.wires.filter((w) => !drop.includes(w.id)), ...wires]
});

// The fix each lesson teaches.
export const FIXES: Record<string, (c: Circuit) => Circuit> = {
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
