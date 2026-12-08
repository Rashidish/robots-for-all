import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import start from '../../../../content/circuits/led-resistor.json';
import { circuitChoices, circuitFile, fromLabHash, labOpenLink, readCircuitFile } from './evidence';
import { CIRCUITS_KEY } from './saved';

const circuit = start.circuit as Circuit;
const store = (items: Record<string, string>) => ({ getItem: (k: string) => items[k] ?? null });

describe('a circuit as evidence (electronics lab EL-d3)', () => {
  it("offers the lesson's own lab circuit first, then My circuits; empty ones are left out", () => {
    const s = store({
      'rfa-lab-circuit:lessons/p2-led-01:led-resistor': JSON.stringify(circuit),
      [CIRCUITS_KEY]: JSON.stringify([
        { id: 'c1', name: 'Night light', updated: 2, circuit },
        { id: 'c2', name: 'Empty', updated: 3, circuit: { parts: [], wires: [] } }
      ])
    });
    const choices = circuitChoices(s, 'rfa-lab-circuit:lessons/p2-led-01:led-resistor', 'Lesson');
    expect(choices.map((c) => [c.id, c.name])).toEqual([
      ['lesson', 'Lesson'],
      ['c1', 'Night light']
    ]);
    expect(circuitChoices(store({}), undefined, 'Lesson')).toEqual([]);
    expect(circuitChoices(store({ k: 'not json' }), 'k', 'Lesson')).toEqual([]);
  });

  it('hands in the parts and wires only, never the name, and reads them back', () => {
    const text = circuitFile({ id: 'c1', name: "Thabo's light", circuit });
    expect(text).not.toContain('Thabo');
    expect(readCircuitFile(JSON.parse(text))).toEqual(circuit);
    expect(readCircuitFile({ format: 'robot-for-all-program', version: 1 })).toBeNull();
    expect(
      readCircuitFile({
        format: 'robot-for-all-circuit',
        version: 1,
        circuit: { parts: [{ id: 'b', kind: 'battery', at: {}, props: { volts: 12 } }], wires: [] }
      })
    ).toBeNull();
  });

  it('opens in the lab through #open=, and refuses anything else', () => {
    const link = labOpenLink(circuitFile({ id: 'lesson', name: 'x', circuit }));
    expect(link).toMatch(/^\/electronics\/lab\/#open=[A-Za-z0-9_-]+$/);
    expect(fromLabHash(link.slice(link.indexOf('#')))).toEqual(circuit);
    expect(fromLabHash('#open=!!')).toBeNull();
    expect(fromLabHash('#open=e30')).toBeNull();
    expect(fromLabHash('')).toBeNull();
  });
});
