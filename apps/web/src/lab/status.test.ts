import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { MAIN_PINS, MORE_PINS } from './breakout';
import { PIN_FACTS, pinFact } from './pin-facts';
import { milliamps, statusOf, warnings } from './status';

const mb = {
  id: 'mb',
  kind: 'microbit' as const,
  at: { '3V': 'mb.3V', GND: 'mb.GND', P0: 'mb.P0', P1: 'mb.P1', P2: 'mb.P2' }
};

// A battery pack lighting an LED through a resistor on the top rails.
const light: Circuit = {
  parts: [
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } },
    { id: 'r1', kind: 'resistor', at: { a: 'a5', b: 'a9' }, props: { ohms: 220 } },
    { id: 'led1', kind: 'led', at: { anode: 'b9', cathode: 'b12' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'c5' },
    { id: 'w2', from: '-t3', to: 'c12' }
  ]
};

describe('status bar (EL-23)', () => {
  it('says all is well and gives the battery current', () => {
    const s = statusOf(light, solve(light), false);
    expect(s.first).toBeNull();
    expect(s.amps).toBeGreaterThan(0.002);
    expect(s.amps).toBeLessThan(0.01);
  });

  it('puts the first problem first, with Turn round as the fix for a backwards LED', () => {
    const backwards: Circuit = {
      ...light,
      parts: light.parts.map((p) =>
        p.id === 'led1' ? { ...p, at: { anode: 'b12', cathode: 'b9' } } : p
      )
    };
    const s = statusOf(backwards, solve(backwards), true);
    expect(s.first).toEqual({ key: 'circuit_led_backwards', part: 'led1', fix: 'turn' });
  });

  it('falls back to undo, or to showing the part when there is nothing to undo', () => {
    const short: Circuit = {
      ...light,
      wires: [...light.wires, { id: 'w3', from: '+t5', to: '-t5' }]
    };
    expect(statusOf(short, solve(short), true).first?.fix).toBe('undo');
    expect(statusOf(short, solve(short), false).first?.fix).toBe('show');
  });

  it('has no current reading without a battery pack', () => {
    const c: Circuit = { parts: [mb], wires: [] };
    expect(statusOf(c, solve(c), false).amps).toBeNull();
  });

  it('shows milliamps the way a meter does', () => {
    expect(milliamps(0.0054)).toBe('5.4');
    expect(milliamps(0.0254)).toBe('25');
  });
});

describe('the lab’s own warnings (EL-23, EL-26)', () => {
  it('warns when a battery pack in use has its ground apart from the micro:bit’s', () => {
    const c: Circuit = { parts: [mb, ...light.parts], wires: light.wires };
    expect(warnings(c)).toEqual([{ key: 'lab_warn_grounds', part: 'bat1' }]);
    const joined: Circuit = { ...c, wires: [...c.wires, { id: 'w9', from: '-t9', to: 'mb.GND' }] };
    expect(warnings(joined)).toEqual([]);
    expect(statusOf(c, solve(c), true).first?.fix).toBe('grounds');
  });

  it('warns about a battery’s + on GND instead of asking to join the grounds', () => {
    const c: Circuit = {
      parts: [mb, ...light.parts],
      wires: [...light.wires, { id: 'w9', from: '+t9', to: 'mb.GND' }]
    };
    expect(warnings(c).map((w) => w.key)).toEqual(['lab_warn_plus_ground']);
  });

  it('warns when the battery’s + is joined to the micro:bit’s 3V', () => {
    const c: Circuit = {
      parts: [mb, light.parts[0] ?? mb],
      wires: [
        { id: 'w1', from: '+t3', to: 'mb.3V' },
        { id: 'w2', from: '-t3', to: 'mb.GND' }
      ]
    };
    expect(warnings(c).map((w) => w.key)).toEqual(['lab_warn_rails_joined']);
  });

  it('warns when a motor is powered by the micro:bit (EL-26)', () => {
    const c: Circuit = {
      parts: [mb, { id: 'm1', kind: 'motor', at: { a: 'a20', b: 'a22' } }],
      wires: [
        { id: 'w1', from: 'mb.3V', to: 'c20' },
        { id: 'w2', from: 'mb.GND', to: 'c22' }
      ]
    };
    expect(warnings(c)).toEqual([{ key: 'lab_warn_motor_power', part: 'm1' }]);
  });
});

describe('pin facts (EL-25)', () => {
  it('has a fact for every pin the breakout draws', () => {
    for (const name of [...MAIN_PINS, ...MORE_PINS]) expect(PIN_FACTS[name]).toBeDefined();
  });

  it('says what a pin can do and what shares it', () => {
    const t = (k: string) => k;
    expect(pinFact('P0', t)).toBe(
      'lab_pin_can lab_pin_digital, lab_pin_analogue, lab_pin_touch, lab_pin_servo.'
    );
    expect(pinFact('P3', t)).toBe(
      'lab_pin_can lab_pin_digital, lab_pin_analogue. lab_pin_shared_display'
    );
    expect(pinFact('3V', t)).toBe('lab_pin_fact_power');
    expect(pinFact('nope', t)).toBeNull();
  });
});
