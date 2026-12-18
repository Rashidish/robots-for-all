import { describe, expect, it } from 'vitest';
import { emptyGrid, exampleGrid, Learner, searchFrames, step } from './grid';

describe('path finding (AI-17)', () => {
  it('finds a shortest route and shows the search step by step', () => {
    const g = emptyGrid(4);
    const frames = searchFrames(g);
    const last = frames[frames.length - 1];
    expect(last?.path).toHaveLength(7); // 3 across + 3 down + the start
    expect(frames.length).toBeGreaterThan(3);
    expect(frames[1]?.visited).toEqual([0]);
  });

  it('goes round walls and says when there is no way through', () => {
    const g = exampleGrid();
    const path = searchFrames(g).at(-1)?.path ?? [];
    expect(path[0]).toBe(g.start);
    expect(path.at(-1)).toBe(g.goal);
    for (let i = 1; i < path.length; i++) {
      const moved = [0, 1, 2, 3].some((m) => step(g, path[i - 1] ?? 0, m) === path[i]);
      expect(moved).toBe(true);
    }
    const blocked = emptyGrid(3);
    blocked.walls[5] = true;
    blocked.walls[7] = true;
    expect(searchFrames(blocked).at(-1)?.path).toEqual([]);
  });
});

describe('the maze learner (AI-16)', () => {
  it('gets better round by round and finds a shortest route', () => {
    const g = exampleGrid();
    const shortest = searchFrames(g).at(-1)?.path ?? [];
    const learner = new Learner(g, undefined, 7);
    for (let i = 0; i < 300; i++) learner.round();
    const first = learner.rounds.slice(0, 10).reduce((a, r) => a + r.score, 0) / 10;
    const last = learner.rounds.slice(-10).reduce((a, r) => a + r.score, 0) / 10;
    expect(last).toBeGreaterThan(first);
    expect(learner.route()).toEqual(expect.arrayContaining([g.goal]));
    expect(learner.route()).toHaveLength(shortest.length);
  });

  it('is the same on every phone (seeded)', () => {
    const a = new Learner(exampleGrid(), undefined, 3);
    const b = new Learner(exampleGrid(), undefined, 3);
    for (let i = 0; i < 20; i++) expect(a.round()).toEqual(b.round());
  });
});
