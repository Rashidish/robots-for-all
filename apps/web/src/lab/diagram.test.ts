import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { DIAGRAM, layoutDiagram } from './diagram';

const ledCircuit: Circuit = {
  parts: [
    { id: 'led1', kind: 'led', at: { anode: 'b6', cathode: 'b7' }, props: { colour: 'red' } },
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'r1', kind: 'resistor', at: { a: 'a3', b: 'a6' }, props: { ohms: 220 } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'e3' },
    { id: 'w2', from: 'e7', to: '-t7' }
  ]
};

describe('the circuit diagram (EL-3)', () => {
  it('draws one line per node, highest voltage on the left, the battery first', () => {
    const d = layoutDiagram(ledCircuit, solve(ledCircuit));
    // + (4.5 V), between resistor and LED, and − (0 V): three lines.
    expect(d.lines).toHaveLength(3);
    expect(d.rows.map((r) => r.part.id)).toEqual(['bat1', 'led1', 'r1']);
    const [plus, middle, minus] = d.lines.map((l) => l.x);
    const row = (id: string) => d.rows.find((r) => r.part.id === id);
    // The battery from + to −, the resistor from + to the middle, the LED from the middle to −.
    expect([row('bat1')?.x1, row('bat1')?.x2]).toEqual([plus, minus]);
    expect([row('r1')?.x1, row('r1')?.x2]).toEqual([plus, middle]);
    expect([row('led1')?.x1, row('led1')?.x2]).toEqual([middle, minus]);
    expect(d.lines[0]?.joins).toEqual([DIAGRAM.margin, DIAGRAM.margin + 2 * DIAGRAM.row]);
  });

  it('a potentiometer has its wiper on its own line', () => {
    const c: Circuit = {
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 6 } },
        {
          id: 'pot1',
          kind: 'potentiometer',
          at: { a: 'a1', w: 'a2', b: 'a3' },
          props: { ohms: 10_000, level: 0.5 }
        }
      ],
      wires: [
        { id: 'w1', from: '+t3', to: 'e1' },
        { id: 'w2', from: 'e3', to: '-t3' }
      ]
    };
    const d = layoutDiagram(c, solve(c));
    expect(d.lines).toHaveLength(3);
    const pot = d.rows.find((r) => r.part.id === 'pot1');
    expect(pot?.wiperX).toBe(d.lines[1]?.x);
  });

  it('an empty circuit is an empty diagram', () => {
    const d = layoutDiagram({ parts: [], wires: [] }, solve({ parts: [], wires: [] }));
    expect(d.lines).toEqual([]);
    expect(d.rows).toEqual([]);
  });
});
