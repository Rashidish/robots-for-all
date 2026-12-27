// Nuggets in the electronics lab (nuggets NG-i1): the format, the three goals read for a circuit,
// and every lab Nugget in content/nuggets reachable with three stars from its starting circuit.
import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { type GoalCheck, goalMet } from '../lab/goal';
import { FIXES } from '../lab/lesson-fixes';
import { warnings } from '../lab/status';
import {
  LAB_OWN,
  LAB_TIDY,
  addLabRun,
  isLabFile,
  labNuggetProblems,
  labNuggetSchema,
  recordLabRun,
  type LabNuggetKnown
} from './lab';
import { EMPTY, readResults, starsOf } from './progress';
import { getLabNuggets } from './load';

const good = {
  id: 'light-it-safely',
  tool: 'lab',
  circuit: 'lab-first-light',
  short: 2,
  band: '3-4',
  caps: [],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const known: LabNuggetKnown = {
  folder: 'light-it-safely',
  circuits: new Map([
    ['lab-first-light', { published: false, goal: true }],
    ['lab-basics', { published: true, goal: false }]
  ]),
  words: {
    nugget_light_it_safely_title: 'Light it safely',
    nugget_light_it_safely_goal: 'Light the LED.',
    nugget_light_it_safely_tip: 'A short tip.'
  },
  caps: () => []
};

describe('the lab Nugget format (NG-1, NG-i1)', () => {
  it('accepts a good lab Nugget, and tells it from a simulator one', () => {
    expect(labNuggetProblems(good, known)).toEqual([]);
    expect(isLabFile(good)).toBe(true);
    expect(isLabFile({ ...good, tool: 'simulator' })).toBe(false);
  });

  it.each([
    ['a circuit that does not exist', { ...good, circuit: 'nowhere' }, '"nowhere" not found'],
    ['a circuit with no goal', { ...good, circuit: 'lab-basics' }, 'has no goal'],
    ['a published Nugget nobody reviewed', { ...good, status: 'published' }, 'reviewed_by'],
    ['an id that is not the folder', { ...good, id: 'other-one' }, 'must match the folder'],
    ['no wires for the short star', { ...good, short: 0 }, 'short'],
    ['an unknown field', { ...good, locked: true }, 'locked']
  ])('refuses %s', (_name, raw, problem) => {
    expect(labNuggetProblems(raw, known).join('\n')).toContain(problem);
  });

  it('a published lab Nugget uses only a published circuit', () => {
    const raw = { ...good, status: 'published', reviewed_by: 'A Reviewer' };
    expect(labNuggetProblems(raw, known).join('\n')).toContain('"lab-first-light" is not');
  });

  it('needs its three words', () => {
    const words = { nugget_light_it_safely_title: 'Light it safely' };
    expect(labNuggetProblems(good, { ...known, words }).join('\n')).toContain(
      'nugget_light_it_safely_tip'
    );
  });

  it('has nothing that could lock a Nugget (NG-5: never a gate)', () => {
    for (const f of Object.keys(labNuggetSchema.shape))
      expect(f).not.toMatch(/lock|gate|unlock|requires|prerequisite/);
  });
});

describe('the three goals in the lab (NG-3)', () => {
  const goals = { world: LAB_OWN, maps: [LAB_TIDY] };

  it('works, short and tidy are each a star, and stay reached', () => {
    let r = addLabRun(EMPTY, { works: true, wires: 5, tidy: false }, 2);
    expect([r.works, r.short, starsOf(r, goals)]).toEqual([true, false, 1]);
    r = addLabRun(r, { works: true, wires: 2, tidy: false }, 2);
    expect([r.short, starsOf(r, goals), r.best]).toEqual([true, 2, 2]);
    r = addLabRun(r, { works: true, wires: 6, tidy: true }, 2);
    expect([starsOf(r, goals), r.best, r.tries]).toEqual([3, 2, 3]);
  });

  it('a circuit that does not work earns nothing, however tidy', () => {
    const r = addLabRun(EMPTY, { works: false, wires: 1, tidy: true }, 2);
    expect([r.tries, starsOf(r, goals)]).toEqual([1, 0]);
  });

  it('is kept on the phone with the other Nuggets', () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v)
    };
    recordLabRun(storage, 'light-it-safely', { works: true, wires: 2, tidy: true }, 2);
    expect(starsOf(readResults(storage)['light-it-safely'] ?? EMPTY, goals)).toBe(3);
  });
});

const circuitFiles = import.meta.glob<{ id: string; circuit: Circuit; goal?: GoalCheck[] }>(
  '../../../../content/circuits/*.json',
  { eager: true, import: 'default' }
);
const circuitFile = (id: string) => Object.values(circuitFiles).find((c) => c.id === id);

describe('the lab Nuggets in content/nuggets', () => {
  const labs = getLabNuggets();

  it('there are some', () => {
    expect(labs.length).toBeGreaterThanOrEqual(5);
  });

  for (const n of labs)
    it(`${n.id}: not met at the start, three stars with the lesson's fix`, () => {
      const file = circuitFile(n.circuit);
      const goal = file?.goal ?? [];
      expect(goal.length).toBeGreaterThan(0);
      if (!file) return;
      expect(goalMet(file.circuit, goal).every(Boolean)).toBe(false);
      const fix = FIXES[n.circuit];
      expect(fix, `a reference answer for ${n.circuit}`).toBeDefined();
      if (!fix) return;
      const fixed = fix(file.circuit);
      expect(goalMet(fixed, goal).every(Boolean)).toBe(true);
      expect(fixed.wires.length).toBeLessThanOrEqual(n.short);
      expect(warnings(fixed)).toEqual([]);
    });
});
