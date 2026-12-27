// The map given in the program (nuggets NG-14): the maze as rows, written into the MAZE line, and
// the format's checks for a pathfinding level.
import { describe, expect, it } from 'vitest';
import { generateMaze, isOpenEast } from '../../../../packages/sim/src/index';
import { MAP_LINE, mazeRows, withGivenMap } from './given-map';
import { nuggetParam, readNuggetParam } from './progress';
import { allNuggetProblems, getNuggets, nuggetLink } from './load';
import { nuggetProblems, type NuggetKnown } from './schema';

describe('the maze as rows (NG-14)', () => {
  it('is (2n + 1) square, walled all round, with S at the start and F at the finish', () => {
    for (const size of [3, 4, 5, 6]) {
      const rows = mazeRows({ size, seed: 9 });
      expect(rows).toHaveLength(2 * size + 1);
      for (const r of rows) expect(r).toHaveLength(2 * size + 1);
      expect(rows[0]).toMatch(/^#+$/);
      expect(rows.at(-1)).toMatch(/^#+$/);
      for (const r of rows) expect(r.startsWith('#') && r.endsWith('#')).toBe(true);
      expect(rows[1]?.[1]).toBe('S');
      expect(rows[2 * size - 1]?.[2 * size - 1]).toBe('F');
    }
  });

  it('shows each gap the simulator builds, and the same number gives the same maze', () => {
    const m = generateMaze(12, 5);
    const rows = mazeRows({ size: 5, seed: 12 });
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 4; c++)
        expect(rows[2 * r + 1]?.[2 * c + 2] === '.').toBe(isOpenEast(m, c, r));
    expect(mazeRows({ size: 5, seed: 12 })).toEqual(rows);
    expect(mazeRows({ size: 5, seed: 13 })).not.toEqual(rows);
  });

  it('a perfect maze: open squares joined without loops (squares - 1 gaps)', () => {
    const rows = mazeRows({ size: 4, seed: 7 });
    const open = rows.join('').replace(/[^.SF]/g, '').length;
    expect(open).toBe(16 + 15);
  });
});

describe('the MAZE line', () => {
  const program = 'import rfa_robot\n\nMAZE = []\nprint(len(MAZE))\n';

  it('is filled with the maze shown, on the same line (line numbers stay the same)', () => {
    const out = withGivenMap(program, { size: 3, seed: 2 });
    const line = out.split('\n')[2] ?? '';
    expect(line).toBe(
      `MAZE = [${mazeRows({ size: 3, seed: 2 })
        .map((r) => JSON.stringify(r))
        .join(', ')}]`
    );
    expect(out.split('\n')).toHaveLength(program.split('\n').length);
  });

  it('is filled again whatever the learner left in it, and nothing else changes', () => {
    const edited = program.replace('MAZE = []', 'MAZE = ["#"]  # mine');
    expect(withGivenMap(edited, { size: 3, seed: 2 })).toBe(
      withGivenMap(program, { size: 3, seed: 2 })
    );
    expect(withGivenMap('x = 1\n', { size: 3, seed: 2 })).toBe('x = 1\n');
    expect(withGivenMap(program, null)).toBe(program);
    expect(MAP_LINE.test('  MAZE = []')).toBe(false);
  });
});

describe('a pathfinding level in the format and the link', () => {
  const known = (code: string | undefined, maze = true): NuggetKnown => ({
    folder: 'find-it',
    worlds: new Map([
      ['maze-one', { published: false, maze }],
      ['maze-two', { published: false, maze: true }]
    ]),
    words: { nugget_find_it_title: 'T', nugget_find_it_goal: 'G', nugget_find_it_tip: 'Tip' },
    start: { present: true, ...(code ? { code } : {}) },
    caps: () => []
  });
  const raw = {
    id: 'find-it',
    tool: 'simulator',
    world: 'maze-one',
    maps: ['maze-two'],
    start: 'start',
    checks: [{ check: 'goal' }],
    short: 50,
    band: 'advanced',
    given_map: true,
    status: 'in_review',
    ai_generated: true,
    reviewed_by: null
  };

  it('needs maze worlds and a typed MAZE line', () => {
    expect(nuggetProblems(raw, known('MAZE = []\n'))).toEqual([]);
    expect(nuggetProblems(raw, known('MAZE = []\n', false)).join()).toContain(
      "isn't a maze course"
    );
    expect(nuggetProblems(raw, known('x = 1\n')).join()).toContain('"MAZE = []" line');
    expect(nuggetProblems(raw, known(undefined)).join()).toContain('"MAZE = []" line');
  });

  it('the link says the map is given, and reads back', () => {
    const p = nuggetParam({
      id: 'find-it',
      short: 50,
      ticks: false,
      maps: ['maze-two'],
      givenMap: true
    });
    expect(p).toBe('find-it~50~sm~maze-two');
    expect(readNuggetParam(p, 'maze-one')?.givenMap).toBe(true);
    expect(readNuggetParam('find-it~50~s~maze-two', 'maze-one')?.givenMap).toBeUndefined();
    expect(readNuggetParam('find-it~50~x~maze-two', 'maze-one')).toBeNull();
  });

  it('Find the way is in content/nuggets, checked, and its link gives the map', () => {
    expect(allNuggetProblems()).toEqual([]);
    const n = getNuggets().find((x) => x.id === 'find-the-way');
    expect(n?.given_map).toBe(true);
    expect(n && nuggetLink(n)).toContain(
      '&nugget=find-the-way~50~sm~maze-at-dusk~maze-by-moonlight'
    );
  });
});
