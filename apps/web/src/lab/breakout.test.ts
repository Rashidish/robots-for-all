import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { jobOf, layoutBreakout, MAIN_PINS, MORE_PINS } from './breakout';

// A night light on P0: P0 → resistor → LED → GND, all on the breadboard.
const nightLight: Circuit = {
  parts: [
    {
      id: 'mb',
      kind: 'microbit',
      at: { '3V': 'mb.3V', GND: 'mb.GND', P0: 'mb.P0', P1: 'mb.P1', P2: 'mb.P2' }
    },
    { id: 'r1', kind: 'resistor', at: { a: 'a5', b: 'a9' }, props: { ohms: 220 } },
    { id: 'led1', kind: 'led', at: { anode: 'b9', cathode: 'b12' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: 'mb.P0', to: 'c5' },
    { id: 'w2', from: 'mb.GND', to: 'c12' }
  ]
};

describe('breakout view (EL-13)', () => {
  it('draws the micro:bit with its five usable pins, all pins on request', () => {
    const b = layoutBreakout(nightLight);
    expect(b.hub).toEqual({ id: 'mb', kind: 'microbit' });
    expect(b.pins.map((p) => p.name)).toEqual([...MAIN_PINS]);
    const all = layoutBreakout(nightLight, true);
    expect(all.pins).toHaveLength(MAIN_PINS.length + MORE_PINS.length);
    expect(all.pins.find((p) => p.name === 'P5')?.usable).toBe(false);
  });

  it('tags each leg with the pin it is joined to, or the part leg it meets', () => {
    const b = layoutBreakout(nightLight);
    const r1 = b.parts.find((p) => p.id === 'r1');
    const led = b.parts.find((p) => p.id === 'led1');
    expect(r1?.legs.map((l) => l.to)).toEqual(['P0', null]);
    expect(r1?.legs[1]?.tag).toEqual({ kind: 'part', part: 'led1', pin: 'anode' });
    expect(led?.legs.map((l) => [l.to, l.job])).toEqual([
      [null, 'other'],
      ['GND', 'ground']
    ]);
  });

  it('uses the battery pack as the board when there is no micro:bit', () => {
    const b = layoutBreakout({
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } },
        { id: 'led1', kind: 'led', at: { anode: '+t4', cathode: 'e4' } }
      ],
      wires: []
    });
    expect(b.hub).toEqual({ id: 'bat1', kind: 'battery' });
    expect(b.pins.map((p) => [p.name, p.job])).toEqual([
      ['+', 'power'],
      ['-', 'ground']
    ]);
    expect(b.parts[0]?.legs[0]?.to).toBe('+');
    expect(b.parts[0]?.legs[1]?.tag).toEqual({ kind: 'none' });
  });

  it('colours by job', () => {
    expect(['3V', 'GND', 'P0', 'P1', 'P2', 'P9'].map(jobOf)).toEqual([
      'power',
      'ground',
      'p0',
      'p1',
      'p2',
      'other'
    ]);
  });
});
