import { describe, expect, it } from 'vitest';
import {
  builderProblems,
  classNuggetId,
  classNuggetLink,
  fetchClassNuggets,
  keptClassNuggets,
  readClassNuggets,
  wordsOk,
  type BuilderWorld
} from './builder';
import { readNuggetParam } from './progress';
import { decodeChecks } from '../code/lesson-checks';
import { fromFile } from '../code/files';

const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ROW = {
  id: ID,
  class_id: 'c1',
  world: 'box-and-back',
  maps: ['open-floor'],
  needs_goal: true,
  short: 8,
  title: 'Into the box and home',
  tip: 'Count how far the box is.'
};
const WORLDS: BuilderWorld[] = [
  { id: 'box-and-back', words: 'Box and back', goal: true },
  { id: 'open-floor', words: 'Open floor', goal: false },
  { id: 'art-floor', words: 'Art floor', goal: false }
];
const FORM = {
  world: 'box-and-back',
  maps: ['open-floor'],
  needsGoal: true,
  short: 8,
  title: 'Into the box',
  tip: 'Count first.'
};

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0
  };
}

describe('the Nugget builder (NG-h1)', () => {
  it('gives a class Nugget a letters-only id of its own', () => {
    const id = classNuggetId(ID);
    expect(id).toMatch(/^cn-[a-p]{32}$/);
    expect(classNuggetId('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe(`cn-${'p'.repeat(32)}`);
  });

  it('reads only good rows', () => {
    expect(readClassNuggets([ROW])).toHaveLength(1);
    for (const bad of [
      { ...ROW, id: 'x' },
      { ...ROW, world: 'Box_1' },
      { ...ROW, maps: [] },
      { ...ROW, maps: ['box-and-back'] },
      { ...ROW, short: 0 },
      { ...ROW, title: 3 }
    ])
      expect(readClassNuggets([bad])).toEqual([]);
    expect(readClassNuggets(null)).toEqual([]);
  });

  it('opens in the editor like a built Nugget: program, world, checks and three goals', () => {
    const [n] = readClassNuggets([ROW]);
    if (!n) throw new Error('no Nugget');
    const link = classNuggetLink(n);
    const hash = new URLSearchParams(link.slice('/code/#'.length));
    expect(hash.get('world')).toBe('box-and-back');
    expect(decodeChecks(hash.get('checks') ?? '')).toEqual([{ check: 'runs' }, { check: 'goal' }]);
    expect(readNuggetParam(hash.get('nugget') ?? '', 'box-and-back')).toEqual({
      id: classNuggetId(ID),
      world: 'box-and-back',
      maps: ['open-floor'],
      short: 8,
      ticks: false
    });
    const open = (hash.get('open') ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const text = new TextDecoder().decode(Uint8Array.from(atob(open), (c) => c.charCodeAt(0)));
    expect(fromFile(text).name).toBe('Into the box and home');
    const [noGoal] = readClassNuggets([{ ...ROW, needs_goal: false }]);
    if (!noGoal) throw new Error('no Nugget');
    expect(classNuggetLink(noGoal)).toContain('&checks=runs&');
  });

  it('checks the form before it is sent', () => {
    expect(builderProblems(FORM, WORLDS)).toEqual([]);
    expect(builderProblems({ ...FORM, world: '' }, WORLDS)).toContain('nuggets_builder_need_world');
    expect(builderProblems({ ...FORM, maps: [] }, WORLDS)).toEqual(['nuggets_builder_need_map']);
    expect(builderProblems({ ...FORM, maps: ['box-and-back'] }, WORLDS)).toEqual([
      'nuggets_builder_need_map'
    ]);
    expect(builderProblems({ ...FORM, world: 'art-floor' }, WORLDS)).toEqual([
      'nuggets_builder_no_goal'
    ]);
    expect(builderProblems({ ...FORM, short: 0 }, WORLDS)).toEqual(['nuggets_builder_need_short']);
    expect(builderProblems({ ...FORM, tip: 'See www.example.org' }, WORLDS)).toEqual([
      'nuggets_builder_bad_tip'
    ]);
    expect(builderProblems({ ...FORM, tip: 'Plug it into the wall socket.' }, WORLDS)).toEqual([
      'nuggets_builder_unsafe'
    ]);
  });

  it('keeps the database’s word rule', () => {
    expect(wordsOk('Use robot.forward(3), then turn 90 degrees.', 200)).toBe(true);
    for (const bad of ['x', 'https://a.org', 'go to robots.co.za', 'a@b.co', 'call 082 555 1234'])
      expect(wordsOk(bad, 200), bad).toBe(false);
  });

  it('keeps the last list per learner for offline', async () => {
    const store = memory();
    const ok = (async () =>
      new Response(JSON.stringify([ROW]), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchClassNuggets(store, 'l1', 't', ok)).toHaveLength(1);
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const kept = await fetchClassNuggets(store, 'l1', 't', down);
    expect(kept.map((n) => [n.id, n.needsGoal])).toEqual([[ID, true]]);
    expect(keptClassNuggets(store, 'l2')).toEqual([]);
  });
});
