import { describe, expect, it } from 'vitest';
import { circuitFileProblems, circuitIds, circuitsProblems, startingCircuit } from './circuits';

describe('starting circuits (electronics lab EL-b2)', () => {
  it('every file in content/circuits is valid', () => {
    expect(circuitsProblems()).toEqual([]);
    expect(circuitIds().has('led-resistor')).toBe(true);
  });

  it('refuses a wrong id, a missing status, extra fields and unsafe circuits', () => {
    expect(
      circuitFileProblems('a.json', {
        id: 'b',
        extra: 1,
        circuit: {
          parts: [
            { id: 'bat', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 9 } }
          ],
          wires: []
        }
      })
    ).toEqual([
      '$.extra: is not a field',
      '$.id: must match the file name',
      '$.status: is required (draft, in_review or published)',
      "$.reviewed_by: is required (null, or the reviewer's name)",
      '$.circuit.parts[0].props.volts: must be 1.5, 3, 4.5 or 6 (AA cells only)'
    ]);
  });

  it('a published circuit names its reviewer (EL-e1)', () => {
    const circuit = { parts: [], wires: [] };
    expect(
      circuitFileProblems('a.json', { id: 'a', status: 'published', reviewed_by: null, circuit })
    ).toEqual(['$.reviewed_by: a published circuit names its reviewer']);
    expect(
      circuitFileProblems('a.json', { id: 'a', status: 'published', reviewed_by: 'R', circuit })
    ).toEqual([]);
  });

  it('the live site shows only published circuits', () => {
    expect(startingCircuit('led-resistor', true)?.parts).toHaveLength(3);
    expect(startingCircuit('led-resistor', false)).toBeNull();
    expect(startingCircuit('nope', true)).toBeNull();
  });
});
