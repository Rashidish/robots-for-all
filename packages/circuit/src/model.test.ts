import { describe, expect, it } from 'vitest';
import { circuitProblems, LIMITS, parseCircuit } from './model';

const led = {
  parts: [
    { id: 'bat', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'r', kind: 'resistor', at: { a: 'a3', b: 'a7' }, props: { ohms: 220 } },
    { id: 'led', kind: 'led', at: { anode: 'b7', cathode: 'a10' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'e3' },
    { id: 'w2', from: 'e10', to: '-t10' }
  ]
};
const copy = () => JSON.parse(JSON.stringify(led)) as typeof led & Record<string, unknown>;

describe('circuit files (EL-1: checked before use)', () => {
  it('accepts a good circuit', () => {
    expect(circuitProblems(led)).toEqual([]);
    expect(parseCircuit(led).parts).toHaveLength(3);
  });

  it('refuses more than 6 V and any battery that is not AA cells', () => {
    for (const volts of [9, 12, 230, 2]) {
      const c = copy();
      c.parts[0] = { ...c.parts[0], props: { volts } } as (typeof c.parts)[0];
      expect(circuitProblems(c)).toEqual([
        '$.parts[0].props.volts: must be 1.5, 3, 4.5 or 6 (AA cells only)'
      ]);
    }
  });

  it('refuses unknown parts, pins, fields and settings', () => {
    const c = copy();
    (c.parts as unknown[]).push({ id: 'mains', kind: 'transformer', at: {} });
    expect(circuitProblems(c)).toEqual(['$.parts[3].kind: is not a lab part']);
    const d = copy();
    (d.parts[2] as unknown as { at: Record<string, string> }).at['gate'] = 'a1';
    (d.parts[1] as unknown as { props: Record<string, unknown> }).props['volts'] = 3;
    d['script'] = 'x';
    expect(circuitProblems(d)).toEqual([
      '$.script: is not a circuit field',
      '$.parts[1].props.volts: only a battery has volts',
      '$.parts[2].at.gate: is not a pin of a led'
    ]);
  });

  it('refuses holes that do not exist, odd resistor values and twice-used ids', () => {
    const c = copy();
    c.parts[1] = {
      ...c.parts[1],
      id: 'bat',
      at: { a: 'k3', b: 'a31' },
      props: { ohms: 123 }
    } as (typeof c.parts)[1];
    expect(circuitProblems(c)).toEqual([
      '$.parts[1].id: is used twice',
      '$.parts[1].at.a: is not a hole or point',
      '$.parts[1].at.b: is not a hole or point',
      '$.parts[1].props.ohms: must be one of 10, 47, 100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000'
    ]);
    expect(() => parseCircuit(c)).toThrow('is used twice');
  });

  it('limits the size of a circuit', () => {
    const c = copy();
    c.wires = Array.from({ length: LIMITS.wires + 1 }, (_, k) => ({
      id: `w${String(k)}`,
      from: 'a1',
      to: 'a2'
    }));
    expect(circuitProblems(c)).toEqual([`$.wires: at most ${String(LIMITS.wires)} wires`]);
    expect(circuitProblems(null)).toEqual(['$: must be an object']);
  });
});
