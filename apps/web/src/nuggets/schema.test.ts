import { describe, expect, it } from 'vitest';
import { nuggetKey, nuggetListed, nuggetProblems, nuggetSchema, type NuggetKnown } from './schema';
import { allNuggetProblems } from './load';

const good = {
  id: 'fix-the-turn',
  tool: 'simulator',
  world: 'follow-the-line',
  maps: ['twisty-line'],
  start: 'start',
  checks: [{ check: 'runs' }, { check: 'goal' }],
  short: 18,
  band: '7-9',
  caps: [],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const known: NuggetKnown = {
  folder: 'fix-the-turn',
  worlds: new Map([
    ['follow-the-line', { published: true }],
    ['twisty-line', { published: false }]
  ]),
  words: {
    nugget_fix_the_turn_title: 'Fix the turn',
    nugget_fix_the_turn_goal: 'Fix it.',
    nugget_fix_the_turn_tip: 'A short tip.'
  },
  start: { present: true },
  caps: () => []
};

describe('the Nugget format (NG-1)', () => {
  it('accepts a good Nugget', () => {
    expect(nuggetProblems(good, known)).toEqual([]);
  });

  it('is a solo level unless marked for two (NG-17)', () => {
    expect(nuggetSchema.parse(good).team).toBe(false);
    expect(nuggetSchema.parse({ ...good, team: true }).team).toBe(true);
    expect(nuggetProblems({ ...good, team: 'yes' }, known)).not.toEqual([]);
  });

  it('keys its words by its id', () => {
    expect(nuggetKey('fix-the-turn', 'tip')).toBe('nugget_fix_the_turn_tip');
  });

  it.each([
    ['an id that is not the folder', { ...good, id: 'other-one' }, 'must match the folder'],
    ['a world that does not exist', { ...good, world: 'nowhere' }, '"nowhere" not found'],
    ['its own world among the maps', { ...good, maps: ['follow-the-line'] }, 'other worlds'],
    ['no goal check', { ...good, checks: [{ check: 'runs' }] }, 'needs a goal check'],
    ['no other map', { ...good, maps: [] }, 'maps'],
    ['a missing start file', { ...good, start: null }, 'start is null'],
    ['CAPS codes on an adults’ Nugget', { ...good, band: 'adults', caps: ['C.1'] }, 'school bands'],
    ['a published Nugget nobody reviewed', { ...good, status: 'published' }, 'reviewed_by'],
    ['an unknown field', { ...good, locked: true }, 'locked']
  ])('refuses %s', (_name, raw, problem) => {
    expect(nuggetProblems(raw, known).join('\n')).toContain(problem);
  });

  it('a published Nugget uses only published worlds', () => {
    const raw = { ...good, status: 'published', reviewed_by: 'A Reviewer' };
    expect(nuggetProblems(raw, known).join('\n')).toContain('"twisty-line" is not');
  });

  it('needs its three words, and a tip short enough for a phone', () => {
    const words = { ...known.words, nugget_fix_the_turn_tip: 'x'.repeat(161) };
    expect(nuggetProblems(good, { ...known, words }).join('\n')).toContain('at most 160');
    const noGoal = Object.fromEntries(
      Object.entries(known.words).filter(([k]) => k !== 'nugget_fix_the_turn_goal')
    );
    expect(nuggetProblems(good, { ...known, words: noGoal }).join('\n')).toContain(
      'nugget_fix_the_turn_goal'
    );
  });

  it('has nothing that could lock a Nugget (NG-5: never a gate)', () => {
    const fields = Object.keys(nuggetSchema.shape);
    for (const f of fields) expect(f).not.toMatch(/lock|gate|unlock|requires|prerequisite/);
  });
});

describe('a level that trains a model is behind the AI Lab switches (NG-14)', () => {
  it('is listed only where the AI Lab is shown', () => {
    expect(nuggetListed({ ai_lab: true }, false)).toBe(false);
    expect(nuggetListed({ ai_lab: true }, true)).toBe(true);
    expect(nuggetListed({ ai_lab: false }, false)).toBe(true);
  });
});

describe('the Nuggets in content/nuggets', () => {
  it('have no problems (the build checks the same)', () => {
    expect(allNuggetProblems()).toEqual([]);
  });
});
