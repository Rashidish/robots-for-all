import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { guidedStart, guideProblems, guideStep, itemBuilt, itemPoints } from './guide';

const target: Circuit = {
  parts: [
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'r1', kind: 'resistor', at: { a: 'c3', b: 'c6' }, props: { ohms: 220 } },
    { id: 'led1', kind: 'led', at: { anode: 'd6', cathode: 'd7' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'a3' },
    { id: 'w2', from: 'a7', to: '-t7' }
  ]
};
const guide = [['r1'], ['led1'], ['w1', 'w2']];

describe('guided build (EL-24)', () => {
  it('checks a guide against its circuit', () => {
    expect(guideProblems(guide, target)).toEqual([]);
    expect(guideProblems('r1', target)).toEqual(['$.guide: must be a list of steps']);
    expect(guideProblems([], target)).toEqual(['$.guide: has 1 to 12 steps']);
    expect(guideProblems([['r9']], target)).toEqual(['$.guide[0]: "r9" is not in the circuit']);
    expect(guideProblems([['r1'], ['r1']], target)).toEqual([
      '$.guide[1]: "r1" is in an earlier step'
    ]);
    expect(guideProblems([['r1', 'led1', 'w1', 'w2', 'bat1']], target)).toEqual([
      '$.guide[0]: names 1 to 4 parts or wires'
    ]);
  });

  it('starts with the guided parts and wires taken out', () => {
    const start = guidedStart(target, guide);
    expect(start.parts.map((p) => p.id)).toEqual(['bat1']);
    expect(start.wires).toEqual([]);
    expect(guideStep(start, target, guide)).toBe(0);
  });

  it('opens a step once the one before is built where the outline shows', () => {
    const start = guidedStart(target, guide);
    // The learner's own ids don't matter; the place does. A resistor goes either way round.
    const withR: Circuit = {
      ...start,
      parts: [
        ...start.parts,
        { id: 'r2', kind: 'resistor', at: { a: 'c6', b: 'c3' }, props: { ohms: 220 } }
      ]
    };
    expect(guideStep(withR, target, guide)).toBe(1);
    // Wrong ohms, or an LED the wrong way round, isn't the step.
    const wrongOhms = structuredClone(withR);
    const r = wrongOhms.parts[1];
    if (r) r.props = { ohms: 10 };
    expect(itemBuilt(wrongOhms, target, 'r1')).toBe(false);
    const backwards: Circuit = {
      ...withR,
      parts: [...withR.parts, { id: 'led2', kind: 'led', at: { anode: 'd7', cathode: 'd6' } }]
    };
    expect(guideStep(backwards, target, guide)).toBe(1);
    // All built, wires either way round: done.
    const all: Circuit = {
      parts: [...withR.parts, { id: 'led2', kind: 'led', at: { anode: 'd6', cathode: 'd7' } }],
      wires: [
        { id: 'wire1', from: 'a3', to: '+t3' },
        { id: 'wire2', from: 'a7', to: '-t7' }
      ]
    };
    expect(guideStep(all, target, guide)).toBe(3);
  });

  it('gives the points an outline marks', () => {
    expect(itemPoints(target, 'led1')).toEqual(['d6', 'd7']);
    expect(itemPoints(target, 'w1')).toEqual(['+t3', 'a3']);
    expect(itemPoints(target, 'nope')).toEqual([]);
  });
});
