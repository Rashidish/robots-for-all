import { describe, expect, it } from 'vitest';
import { netOf } from './breadboard';
import type { Circuit, Part } from './model';
import { connections, solve } from './solve';

// Hand-worked examples. A pack of n AA cells is n × 1.5 V behind n × 0.3 Ω.
const battery = (volts: number, plus = '+t1', minus = '-t1'): Part => ({
  id: 'bat',
  kind: 'battery',
  at: { '+': plus, '-': minus },
  props: { volts }
});
const circuit = (parts: Part[], wires: Circuit['wires'] = []): Circuit => ({ parts, wires });
const problems = (c: Circuit) => solve(c).problems.map((p) => `${p.key}:${p.part}`);

describe('the breadboard', () => {
  it('joins the five holes of a column half, and each rail', () => {
    expect(netOf('a5')).toBe(netOf('e5'));
    expect(netOf('e5')).not.toBe(netOf('f5'));
    expect(netOf('a5')).not.toBe(netOf('a6'));
    expect(netOf('+t1')).toBe(netOf('+t30'));
    expect(netOf('+t1')).not.toBe(netOf('+b1'));
    expect(netOf('mb.P0')).toBe('mb.P0');
  });
});

describe('the solver (electronics lab EL-4, worked examples)', () => {
  it("a resistor divider: Ohm's law and the battery's own resistance", () => {
    // 3 V (0.6 Ω inside) across 1 kΩ + 1 kΩ: I = 3 / 2000.6 = 1.4996 mA; the middle is at 1.4996 V.
    const c = circuit(
      [
        battery(3),
        { id: 'r1', kind: 'resistor', at: { a: 'a1', b: 'a5' }, props: { ohms: 1000 } },
        { id: 'r2', kind: 'resistor', at: { a: 'b5', b: 'a9' }, props: { ohms: 1000 } }
      ],
      [
        { id: 'w1', from: '+t1', to: 'e1' },
        { id: 'w2', from: 'e9', to: '-t9' }
      ]
    );
    const s = solve(c);
    expect(s.parts['r1']?.amps).toBeCloseTo(3 / 2000.6, 6);
    expect(s.parts['bat']?.amps).toBeCloseTo(3 / 2000.6, 6);
    expect((s.volts['a5'] ?? 0) - (s.volts['-t1'] ?? 0)).toBeCloseTo(1000 * (3 / 2000.6), 4);
    expect(s.problems).toEqual([]);
  });

  // Acceptance (§11): an LED with no resistor on 4.5 V burns out; with 220 Ω it lights at 10–15 mA.
  const ledCircuit = (ohms: number | null, colour: 'red' | 'blue' = 'red'): Circuit =>
    circuit(
      [
        battery(4.5),
        ...(ohms === null
          ? []
          : [{ id: 'r', kind: 'resistor', at: { a: 'a3', b: 'a7' }, props: { ohms } } as Part]),
        {
          id: 'led',
          kind: 'led',
          at: { anode: ohms === null ? 'a3' : 'b7', cathode: 'a10' },
          props: { colour }
        }
      ],
      [
        { id: 'w1', from: '+t3', to: 'e3' },
        { id: 'w2', from: 'e10', to: '-t10' }
      ]
    );

  it('an LED with 220 Ω on 4.5 V lights safely at 10–15 mA', () => {
    const s = solve(ledCircuit(220));
    // (4.5 − 1.8) / (220 + 15 + 0.9) = 11.4 mA
    expect(s.parts['led']?.amps).toBeCloseTo(2.7 / 235.9, 5);
    expect(s.parts['led']?.amps).toBeGreaterThan(0.01);
    expect(s.parts['led']?.amps).toBeLessThan(0.015);
    expect(s.parts['led']?.level).toBeGreaterThan(0.5);
    expect(s.problems).toEqual([]);
  });

  it('an LED with no resistor burns out, with its explanation', () => {
    const s = solve(ledCircuit(null));
    expect(s.parts['led']?.amps).toBeGreaterThan(0.1);
    expect(problems(ledCircuit(null))).toEqual(['circuit_led_burnt:led']);
  });

  it('a blue LED needs more volts (3 V) than a red one (1.8 V)', () => {
    const blue = solve(ledCircuit(100, 'blue'));
    const red = solve(ledCircuit(100));
    expect(blue.parts['led']?.amps).toBeCloseTo(1.5 / 115.9, 4);
    expect(red.parts['led']?.amps).toBeGreaterThan(blue.parts['led']?.amps ?? 1);
  });

  it('an LED the wrong way round stays dark and says so', () => {
    const c = ledCircuit(220);
    const led = c.parts.find((p) => p.id === 'led');
    if (led) led.at = { anode: 'a10', cathode: 'b7' };
    const s = solve(c);
    expect(s.parts['led']?.amps).toBe(0);
    expect(problems(c)).toEqual(['circuit_led_backwards:led']);
  });

  it('a short circuit makes the battery hot; a wire is nearly no resistance', () => {
    const c = circuit([battery(3)], [{ id: 'w', from: '+t1', to: '-t1' }]);
    const s = solve(c);
    expect(s.parts['bat']?.amps).toBeGreaterThan(1);
    expect(problems(c)).toEqual(['circuit_battery_short:bat']);
  });

  it('a switch and a push button: open stops the current, closed lets it flow', () => {
    const make = (on: boolean): Circuit =>
      circuit(
        [
          battery(4.5),
          { id: 'sw', kind: 'button', at: { a: 'a1', b: 'a4' }, props: { on } },
          { id: 'r', kind: 'resistor', at: { a: 'b4', b: 'a8' }, props: { ohms: 220 } },
          { id: 'led', kind: 'led', at: { anode: 'b8', cathode: 'a12' } }
        ],
        [
          { id: 'w1', from: '+t1', to: 'e1' },
          { id: 'w2', from: 'e12', to: '-t12' }
        ]
      );
    expect(solve(make(false)).parts['led']?.amps).toBe(0);
    expect(solve(make(true)).parts['led']?.amps).toBeGreaterThan(0.01);
  });

  it('a motor runs on 3 V, is too weak on 1.5 V through a resistor, and turns back when swapped', () => {
    const make = (volts: number, ohms: number | null, swap = false): Circuit =>
      circuit(
        [
          battery(volts),
          ...(ohms === null
            ? []
            : [{ id: 'r', kind: 'resistor', at: { a: 'a1', b: 'a4' }, props: { ohms } } as Part]),
          { id: 'm', kind: 'motor', at: swap ? { a: 'a8', b: 'b4' } : { a: 'b4', b: 'a8' } }
        ],
        [
          { id: 'w1', from: '+t1', to: ohms === null ? 'e4' : 'e1' },
          { id: 'w2', from: 'e8', to: '-t8' }
        ]
      );
    // 3 V behind 0.6 Ω into 5 Ω: 2.68 V across the motor.
    expect(solve(make(3, null)).parts['m']?.volts).toBeCloseTo((3 * 5) / 5.6, 4);
    expect(solve(make(3, null)).parts['m']?.level).toBeGreaterThan(0.8);
    expect(solve(make(3, null, true)).parts['m']?.level).toBeLessThan(-0.8);
    const weak = make(1.5, 47);
    expect(solve(weak).parts['m']?.level).toBe(0);
    expect(problems(weak)).toEqual(['circuit_motor_weak:m']);
  });

  it('an LDR divider: brighter light, lower resistance, higher middle voltage', () => {
    const make = (level: number): Circuit =>
      circuit(
        [
          battery(3),
          { id: 'ldr', kind: 'ldr', at: { a: 'a1', b: 'a5' }, props: { level } },
          { id: 'r', kind: 'resistor', at: { a: 'b5', b: 'a9' }, props: { ohms: 10_000 } }
        ],
        [
          { id: 'w1', from: '+t1', to: 'e1' },
          { id: 'w2', from: 'e9', to: '-t9' }
        ]
      );
    const mid = (level: number) => {
      const s = solve(make(level));
      return (s.volts['a5'] ?? 0) - (s.volts['-t1'] ?? 0);
    };
    // Dark: 100 kΩ over 10 kΩ → about 0.27 V; bright: 1 kΩ over 10 kΩ → about 2.73 V.
    expect(mid(0)).toBeCloseTo((3 * 10_000) / (110_000 + 0.6), 3);
    expect(mid(1)).toBeCloseTo((3 * 10_000) / (11_000 + 0.6), 3);
  });

  it('a distance sensor: nearer hand, higher OUT; no supply, nothing', () => {
    const make = (level: number, volts = 3): Circuit =>
      circuit(
        [
          battery(volts),
          { id: 'ds', kind: 'distance', at: { VCC: 'a1', GND: 'a2', OUT: 'a3' }, props: { level } }
        ],
        [
          { id: 'w1', from: '+t1', to: 'e1' },
          { id: 'w2', from: 'e2', to: '-t2' }
        ]
      );
    const out = (level: number, volts?: number) =>
      solve(make(level, volts)).parts['ds']?.volts ?? 0;
    const s0 = solve(make(0));
    const supply = (s0.volts['a1'] ?? 0) - (s0.volts['a2'] ?? 0);
    expect(supply).toBeGreaterThan(2.9);
    expect(out(0)).toBeCloseTo(supply * 0.1, 1);
    expect(out(1)).toBeCloseTo(supply * 0.9, 1);
    expect(out(0.5)).toBeGreaterThan(out(0.2));
    expect(solve(make(1)).parts['ds']?.level).toBe(1);
    // 1.5 V is too little for it to work: OUT stays at 0.
    expect(Math.abs(out(1, 1.5))).toBeLessThan(0.01);
    expect(solve(make(1, 1.5)).parts['ds']?.level).toBe(0);
  });

  it('a potentiometer sets the wiper voltage', () => {
    const make = (level: number): Circuit =>
      circuit(
        [
          battery(6),
          {
            id: 'pot',
            kind: 'potentiometer',
            at: { a: 'a1', w: 'a2', b: 'a3' },
            props: { ohms: 10_000, level }
          }
        ],
        [
          { id: 'w1', from: '+t1', to: 'e3' },
          { id: 'w2', from: 'e1', to: '-t1' }
        ]
      );
    const wiper = (level: number) => {
      const s = solve(make(level));
      return (s.volts['a2'] ?? 0) - (s.volts['-t1'] ?? 0);
    };
    expect(wiper(0.25)).toBeCloseTo(6 * 0.25 * (10_000 / 10_001.2), 3);
    expect(wiper(0.75)).toBeGreaterThan(wiper(0.25));
  });

  it('a buzzer sounds on 3 V and not on 1.5 V through 220 Ω', () => {
    const make = (volts: number, ohms: number | null): Circuit =>
      circuit(
        [
          battery(volts),
          ...(ohms === null
            ? []
            : [{ id: 'r', kind: 'resistor', at: { a: 'a1', b: 'a4' }, props: { ohms } } as Part]),
          { id: 'bz', kind: 'buzzer', at: { '+': 'b4', '-': 'a8' } }
        ],
        [
          { id: 'w1', from: '+t1', to: ohms === null ? 'e4' : 'e1' },
          { id: 'w2', from: 'e8', to: '-t8' }
        ]
      );
    expect(solve(make(3, null)).parts['bz']?.level).toBe(1);
    expect(solve(make(1.5, 220)).parts['bz']?.level).toBe(0);
  });
});

describe('the micro:bit and the motor driver (EL-7)', () => {
  const microbit = (outputs: Record<string, 0 | 1>): Part => ({
    id: 'mb',
    kind: 'microbit',
    at: { '3V': 'mb.3V', GND: 'mb.GND', P0: 'mb.P0', P1: 'mb.P1', P2: 'mb.P2' },
    props: { outputs }
  });

  it('a pin set to 1 lights an LED through 100 Ω; set to 0 it is dark', () => {
    const make = (on: 0 | 1): Circuit =>
      circuit(
        [
          microbit({ P0: on }),
          { id: 'r', kind: 'resistor', at: { a: 'a2', b: 'a6' }, props: { ohms: 100 } },
          { id: 'led', kind: 'led', at: { anode: 'b6', cathode: 'a10' } }
        ],
        [
          { id: 'w1', from: 'mb.P0', to: 'e2' },
          { id: 'w2', from: 'e10', to: 'mb.GND' }
        ]
      );
    // (3 − 1.8) / (50 + 100 + 15) = 7.3 mA: within a pin's safe current.
    const lit = solve(make(1));
    expect(lit.parts['led']?.amps).toBeCloseTo(1.2 / 165, 5);
    expect(lit.problems).toEqual([]);
    expect(solve(make(0)).parts['led']?.amps).toBe(0);
  });

  it('a button read on a pin: pressed reads 1, released reads 0 (with a pull-down)', () => {
    const make = (on: boolean): Circuit =>
      circuit(
        [
          microbit({}),
          { id: 'b', kind: 'button', at: { a: 'a2', b: 'a5' }, props: { on } },
          { id: 'r', kind: 'resistor', at: { a: 'b5', b: 'a9' }, props: { ohms: 10_000 } }
        ],
        [
          { id: 'w1', from: 'mb.3V', to: 'e2' },
          { id: 'w2', from: 'mb.P1', to: 'c5' },
          { id: 'w3', from: 'e9', to: 'mb.GND' }
        ]
      );
    expect(solve(make(true)).reads['mb.P1']).toBe(1);
    expect(solve(make(false)).reads['mb.P1']).toBe(0);
  });

  it('a motor straight on a pin is too much for it: use the motor driver', () => {
    const c = circuit([
      microbit({ P0: 1 }),
      { id: 'm', kind: 'motor', at: { a: 'mb.P0', b: 'mb.GND' } }
    ]);
    expect(problems(c)).toContain('circuit_pin_overload:mb');
  });

  it('the motor driver turns the motor one way, the other way, or not at all', () => {
    const make = (p1: 0 | 1, p2: 0 | 1): Circuit =>
      circuit(
        [
          microbit({ P1: p1, P2: p2 }),
          battery(3, 'bat.+', 'bat.-'),
          {
            id: 'drv',
            kind: 'motor-driver',
            at: {
              IN1: 'mb.P1',
              IN2: 'mb.P2',
              VM: 'bat.+',
              GND: 'bat.-',
              OUT1: 'drv.OUT1',
              OUT2: 'drv.OUT2'
            }
          },
          { id: 'm', kind: 'motor', at: { a: 'drv.OUT1', b: 'drv.OUT2' } }
        ],
        [{ id: 'w', from: 'mb.GND', to: 'bat.-' }]
      );
    expect(solve(make(1, 0)).parts['m']?.level).toBeGreaterThan(0.6);
    expect(solve(make(0, 1)).parts['m']?.level).toBeLessThan(-0.6);
    expect(solve(make(0, 0)).parts['m']?.level).toBe(0);
    expect(solve(make(1, 1)).parts['m']?.level).toBe(0);
    expect(problems(make(1, 0))).toEqual([]);
  });
});

describe('speed (EL-4: under 50 ms for 30 parts on a low-end phone)', () => {
  it('solves a 30-part circuit with LEDs well within budget here', () => {
    const parts: Part[] = [battery(4.5)];
    const wires: Circuit['wires'] = [];
    for (let k = 0; k < 14; k += 1) {
      const col = 1 + 2 * k;
      parts.push({
        id: `r${String(k)}`,
        kind: 'resistor',
        at: { a: `a${String(col)}`, b: `a${String(col + 1)}` },
        props: { ohms: 330 }
      });
      parts.push({
        id: `l${String(k)}`,
        kind: 'led',
        at: { anode: `b${String(col + 1)}`, cathode: `f${String(col + 1)}` }
      });
      wires.push({ id: `p${String(k)}`, from: '+t1', to: `e${String(col)}` });
      wires.push({ id: `m${String(k)}`, from: `j${String(col + 1)}`, to: '-b1' });
    }
    parts.push({ id: 'm', kind: 'motor', at: { a: 'a30', b: 'f30' } });
    wires.push(
      { id: 'g', from: '-t1', to: '-b1' },
      { id: 'mp', from: '+t30', to: 'e30' },
      { id: 'mm', from: 'j30', to: '-b30' }
    );
    const start = performance.now();
    for (let k = 0; k < 10; k += 1) solve({ parts, wires });
    const each = (performance.now() - start) / 10;
    expect(parts.length).toBe(30);
    expect(each).toBeLessThan(10);
    const s = solve({ parts, wires });
    expect(s.parts['l0']?.amps).toBeGreaterThan(0.005);
  });
});

describe('connections (for the circuit diagram, EL-3)', () => {
  it('joins points by wires and breadboard strips, and nothing else', () => {
    const node = connections({
      parts: [{ id: 'r', kind: 'resistor', at: { a: 'a1', b: 'a5' }, props: { ohms: 220 } }],
      wires: [{ id: 'w', from: 'e5', to: '+t9' }]
    });
    expect(node('a1')).toBe(node('e1'));
    expect(node('a5')).toBe(node('+t1'));
    expect(node('a1')).not.toBe(node('a5'));
  });
});
