// Nuggets in Machines (nuggets NG-i2): the format, the link to the topic's Try it, the three goals
// read from the Try it's stars, and every Machines Nugget in content/nuggets pointing at a real
// challenge.
import { describe, expect, it } from 'vitest';
import {
  isMachinesFile,
  machineNuggetHref,
  machineNuggetProblems,
  machineNuggetSchema,
  tryItGoals,
  type MachineNuggetKnown
} from './machines';
import { allNuggetProblems, getMachineNuggets, machineChallenge } from './load';

const good = {
  id: 'gears-the-same-way',
  tool: 'machines',
  topic: 'gear-train',
  challenge: 'same_way_round',
  band: '5-6',
  caps: [],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const known: MachineNuggetKnown = {
  folder: 'gears-the-same-way',
  challenges: new Map([
    ['same_way_round', { topic: 'gear-train', published: false, targets: [1], changes: 2 }]
  ]),
  words: {
    nugget_gears_the_same_way_title: 'Gears the same way',
    nugget_gears_the_same_way_goal: 'Make it turn the same way.',
    nugget_gears_the_same_way_tip: 'A short tip.'
  },
  caps: () => []
};

describe('the Machines Nugget format (NG-1, NG-i2)', () => {
  it('accepts a good Machines Nugget, and tells it from the others', () => {
    expect(machineNuggetProblems(good, known)).toEqual([]);
    expect(isMachinesFile(good)).toBe(true);
    expect(isMachinesFile({ ...good, tool: 'lab' })).toBe(false);
  });

  it.each([
    ['a challenge in no Try it', { ...good, challenge: 'nowhere' }, 'in no Try it'],
    ['the wrong topic for the challenge', { ...good, topic: 'cam' }, 'not "cam"'],
    ['a published Nugget nobody reviewed', { ...good, status: 'published' }, 'reviewed_by'],
    ['an id that is not the folder', { ...good, id: 'other-one' }, 'must match the folder'],
    ['an unknown field', { ...good, locked: true }, 'locked']
  ])('refuses %s', (_name, raw, problem) => {
    expect(machineNuggetProblems(raw, known).join('\n')).toContain(problem);
  });

  it('a published Machines Nugget uses only a published Try it', () => {
    const raw = { ...good, status: 'published', reviewed_by: 'A Reviewer' };
    expect(machineNuggetProblems(raw, known).join('\n')).toContain('"gear-train" is not');
  });

  it('has nothing that could lock a Nugget (NG-5: never a gate)', () => {
    for (const f of Object.keys(machineNuggetSchema.shape))
      expect(f).not.toMatch(/lock|gate|unlock|requires|prerequisite/);
  });

  it('opens the topic page with the challenge at its first target (the class link)', () => {
    const n = machineNuggetSchema.parse(good);
    expect(
      machineNuggetHref(n, { topic: 'gear-train', published: true, targets: [3, 4], changes: 2 })
    ).toBe('/machines/gear-train/?tryit=same_way_round&target=3#tryit-title');
  });

  it("reads the three goals from the Try it's stars", () => {
    expect(tryItGoals(0)).toEqual({ works: false, short: false, everyMap: false });
    expect(tryItGoals(2)).toEqual({ works: true, short: true, everyMap: false });
    expect(tryItGoals(3)).toEqual({ works: true, short: true, everyMap: true });
  });
});

describe('the Machines Nuggets in content/nuggets', () => {
  it('there are some, each on a real challenge in its topic, with no problems', () => {
    expect(allNuggetProblems()).toEqual([]);
    const all = getMachineNuggets();
    expect(all.length).toBeGreaterThanOrEqual(5);
    for (const n of all) expect(machineChallenge(n).topic).toBe(n.topic);
  });
});
