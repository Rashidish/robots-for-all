import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { connections } from '../../../../packages/circuit/src/solve';
import {
  BREAKOUT,
  jobOf,
  joinGrounds,
  joinLeg,
  layoutBreakout,
  JOIN_LANE,
  pointOf,
  legChoices,
  MAIN_PINS,
  mistakes,
  MORE_PINS
} from './breakout';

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

// An LED with its short leg on GND and its long leg not joined yet.
const loose: Circuit = {
  parts: [
    {
      id: 'mb',
      kind: 'microbit',
      at: { '3V': 'mb.3V', GND: 'mb.GND', P0: 'mb.P0', P1: 'mb.P1', P2: 'mb.P2' }
    },
    { id: 'led1', kind: 'led', at: { anode: 'a20', cathode: 'a22' }, props: { colour: 'red' } },
    { id: 'r1', kind: 'resistor', at: { a: 'f5', b: 'f9' }, props: { ohms: 220 } }
  ],
  wires: [{ id: 'w1', from: 'mb.GND', to: 'c22' }]
};

describe('tap a leg, then pick where it goes (EL-21)', () => {
  it("lists the board pins, then the other parts' legs", () => {
    const list = legChoices(loose, 'led1', 'anode');
    expect(list.map((c) => (c.kind === 'pin' ? c.name : `${c.name}.${String(c.pin)}`))).toEqual([
      ...MAIN_PINS,
      'led1.cathode',
      'r1.a',
      'r1.b'
    ]);
  });

  it('greys out an LED straight to 3V, and a part joined to itself', () => {
    const list = legChoices(loose, 'led1', 'anode');
    expect(list.find((c) => c.name === '3V')?.reason).toBe('lab_unsafe_led_burnt');
    expect(list.find((c) => c.pin === 'cathode')?.reason).toBe('lab_unsafe_same_part');
    expect(list.find((c) => c.name === 'r1' && c.pin === 'a')?.reason).toBeNull();
  });

  it("greys out both legs on one point, and a battery's + on GND", () => {
    expect(legChoices(loose, 'led1', 'anode').find((c) => c.name === 'GND')?.reason).toBe(
      'lab_unsafe_bypassed'
    );
    const withPack: Circuit = {
      parts: [
        ...loose.parts,
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } }
      ],
      wires: loose.wires
    };
    const plus = legChoices(withPack, 'bat1', '+');
    expect(plus.find((c) => c.name === 'GND')?.reason).toBe('lab_unsafe_plus_ground');
    expect(legChoices(withPack, 'bat1', '-').find((c) => c.name === 'GND')?.reason).toBeNull();
  });

  it('marks where a leg is joined already', () => {
    const list = legChoices(loose, 'led1', 'cathode');
    expect(list.find((c) => c.name === 'GND')?.joined).toBe(true);
    expect(list.find((c) => c.name === 'P0')?.joined).toBe(false);
  });

  it('joins a leg with a wire between free holes, moving nothing', () => {
    const next = joinLeg(loose, 'led1', 'anode', 'mb.P0');
    expect(next?.wires.at(-1)).toEqual({ id: 'w2', from: 'b20', to: 'mb.P0' });
    expect(next?.parts).toEqual(loose.parts);
    const toPart = joinLeg(loose, 'led1', 'anode', 'f9');
    expect(toPart?.wires.at(-1)).toEqual({ id: 'w2', from: 'b20', to: 'g9' });
    expect(joinLeg(loose, 'nope', 'a', 'mb.P0')).toBeNull();
  });
});

describe('connect all grounds (EL-22)', () => {
  const pack = {
    id: 'bat1',
    kind: 'battery',
    at: { '+': '+t1', '-': '-t1' },
    props: { volts: 4.5 }
  } as const;

  it('joins the battery − and a driver GND to the micro:bit GND', () => {
    const c: Circuit = { parts: [...loose.parts, pack], wires: loose.wires };
    const { next, key } = joinGrounds(c);
    expect(key).toBe('lab_grounds_done');
    expect(next?.wires.at(-1)).toMatchObject({ to: 'mb.GND' });
    expect(next && joinGrounds(next)).toEqual({ next: null, key: 'lab_grounds_already' });
    expect(joinGrounds(loose)).toEqual({ next: null, key: 'lab_grounds_already' });
    // Only ever grounds: the battery's + and the LED's long leg stay where they were.
    const after = next ? mistakes(next) : null;
    expect(after).toEqual([]);
  });

  it('refuses when joining would short a battery whose + is on GND already', () => {
    const c: Circuit = {
      parts: [...loose.parts, pack],
      wires: [...loose.wires, { id: 'w2', from: '+t2', to: 'mb.GND' }]
    };
    expect(mistakes(c)).toEqual([{ key: 'lab_warn_plus_ground', part: 'bat1' }]);
    expect(joinGrounds(c)).toEqual({ next: null, key: 'lab_unsafe_battery_short' });
  });
});

describe('wiring mistakes (EL-23)', () => {
  it('finds a part with both legs on one point', () => {
    const c: Circuit = {
      parts: loose.parts,
      wires: [...loose.wires, { id: 'w2', from: 'mb.GND', to: 'c20' }]
    };
    expect(mistakes(c)).toEqual([{ key: 'lab_warn_bypassed', part: 'led1' }]);
    expect(mistakes(nightLight)).toEqual([]);
  });

  it('finds an LED the wrong way round with no current flowing (the user report)', () => {
    // + long leg on GND, − short leg on P0: P0 is off, so the engine sees nothing yet.
    const c: Circuit = {
      parts: [
        ...nightLight.parts.slice(0, 1),
        { id: 'led1', kind: 'led', at: { anode: 'b9', cathode: 'b12' }, props: { colour: 'red' } }
      ],
      wires: [
        { id: 'w1', from: 'mb.GND', to: 'c9' },
        { id: 'w2', from: 'mb.P0', to: 'c12' }
      ]
    };
    expect(mistakes(c)).toEqual([{ key: 'lab_warn_reversed', part: 'led1' }]);
    // − leg on 3V is reversed too.
    const onSupply: Circuit = {
      parts: c.parts,
      wires: [
        { id: 'w1', from: 'mb.P0', to: 'c9' },
        { id: 'w2', from: 'mb.3V', to: 'c12' }
      ]
    };
    expect(mistakes(onSupply)).toEqual([{ key: 'lab_warn_reversed', part: 'led1' }]);
  });

  it('finds a distance sensor powered the wrong way round (EL-28)', () => {
    const sensor = (vcc: string, gnd: string): Circuit => ({
      parts: [
        ...nightLight.parts.slice(0, 1),
        { id: 'ds1', kind: 'distance', at: { VCC: 'b9', GND: 'b10', OUT: 'b11' } }
      ],
      wires: [
        { id: 'w1', from: vcc, to: 'c9' },
        { id: 'w2', from: gnd, to: 'c10' }
      ]
    });
    expect(mistakes(sensor('mb.3V', 'mb.GND'))).toEqual([]);
    expect(mistakes(sensor('mb.GND', 'mb.3V'))).toEqual([
      { key: 'lab_warn_reversed', part: 'ds1' }
    ]);
  });

  it('greys GND for an LED’s + leg and 3V for its − leg', () => {
    const c: Circuit = {
      parts: [
        ...nightLight.parts.slice(0, 1),
        { id: 'led1', kind: 'led', at: { anode: 'b9', cathode: 'b12' }, props: { colour: 'red' } }
      ],
      wires: []
    };
    const plus = legChoices(c, 'led1', 'anode');
    expect(plus.find((t) => t.name === 'GND')?.reason).toBe('lab_unsafe_reversed');
    expect(plus.find((t) => t.name === 'P0')?.reason).toBeNull();
    const minus = legChoices(c, 'led1', 'cathode');
    expect(minus.find((t) => t.name === '3V')?.reason).toBe('lab_unsafe_reversed');
    expect(minus.find((t) => t.name === 'GND')?.reason).toBeNull();
  });
});

describe('part-to-part joins are wires (EL-13a)', () => {
  it("draws the night light's resistor-to-LED join as a wire in its own lane", () => {
    const b = layoutBreakout(nightLight);
    expect(b.joins).toHaveLength(1);
    const j = b.joins[0];
    expect([j?.from.part, j?.to.part].sort()).toEqual(['led1', 'r1']);
    expect(j?.job).toBe('other');
    // Left of the parts, right of the board: never through a part.
    expect(j?.x).toBeLessThan(BREAKOUT.partX);
    expect(j?.x).toBeGreaterThan(BREAKOUT.boardX + BREAKOUT.boardW);
  });

  // Every starter circuit: each leg that meets another part's leg away from the board's pins is
  // reached by a drawn wire, and the legs of each such net are all joined to one another.
  const dir = new URL('../../../../content/circuits/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  it.each(files)('%s: every join between parts has a wire', (file) => {
    const { circuit } = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as {
      circuit: Circuit;
    };
    const b = layoutBreakout(circuit);
    const node = connections(circuit);
    const nets = new Map<number, string[]>();
    for (const bp of b.parts) {
      const part = circuit.parts.find((p) => p.id === bp.id);
      if (!part) continue;
      for (const leg of bp.legs) {
        if (leg.to) continue;
        const n = node(pointOf(part, leg.pin));
        nets.set(n, [...(nets.get(n) ?? []), `${bp.id}.${leg.pin}`]);
      }
    }
    for (const legs of nets.values()) {
      if (legs.length < 2) continue;
      // The join wires make one connected chain over exactly these legs.
      const seen = new Set([legs[0]]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const j of b.joins) {
          const a = `${j.from.part}.${j.from.pin}`;
          const c = `${j.to.part}.${j.to.pin}`;
          if (seen.has(a) !== seen.has(c)) {
            seen.add(a);
            seen.add(c);
            grew = true;
          }
        }
      }
      expect([...seen].sort()).toEqual([...legs].sort());
    }
    expect(b.joins.every((j) => j.x >= BREAKOUT.partX - 10 - JOIN_LANE.gap * JOIN_LANE.count)).toBe(
      true
    );
  });
});
