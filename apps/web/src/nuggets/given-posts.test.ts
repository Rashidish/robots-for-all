// The posts given in the program (nuggets NG-14, sorting): the numbers worked out from a world's
// goal, written into the POSTS line, and the format's checks for a sorting level.
import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../../../packages/sim/src/index';
import { POSTS_LINE, givenPosts, withGivenPosts } from './given-posts';
import { nuggetParam, readNuggetParam } from './progress';
import { allNuggetProblems, getNuggets, nuggetLink } from './load';
import { nuggetProblems, type NuggetKnown } from './schema';

const post = (id: string, x: number) => ({ id, x, y: 180, w: 120, h: 240 });
const row = {
  areas: [post('c', 990), post('a', 390), post('b', 690), post('d', 1290)],
  goal: { visit: ['c', 'a', 'b'], stopInside: 'd' }
};

describe('the numbers on the posts (NG-14)', () => {
  it('go left to right, and sorting them gives the goal order', () => {
    const numbers = givenPosts(row);
    expect(numbers).toHaveLength(4);
    const places = [0, 1, 2, 3].sort((i, j) => (numbers?.[i] ?? 0) - (numbers?.[j] ?? 0));
    // Left to right the posts are a, b, c, d; the goal visits c, a, b, then stops in d.
    expect(places.map((i) => 'abcd'[i])).toEqual(['c', 'a', 'b', 'd']);
    expect(new Set(numbers).size).toBe(4);
  });

  it('only for a row of posts its goal visits, each once, then stops in', () => {
    expect(givenPosts({ ...row, goal: { visit: ['c', 'a'], reach: 'd' } })).toBeNull();
    expect(givenPosts({ ...row, goal: { visit: ['c', 'a'], stopInside: 'd' } })).toBeNull();
    expect(givenPosts({ ...row, goal: { visit: ['c', 'c', 'a'], stopInside: 'd' } })).toBeNull();
    expect(givenPosts({ ...row, goal: null })).toBeNull();
    expect(givenPosts({ areas: row.areas.slice(1), goal: { visit: ['a'], stopInside: 'b' } })).toBe(
      null
    );
    expect(givenPosts({ areas: [] })).toBeNull();
  });

  it('reads a built world the same as its file', () => {
    const file = {
      id: 'row',
      version: 1,
      challenge: null,
      size: { w: 1500, h: 600 },
      areas: row.areas,
      start: { x: 150, y: 300, heading: 0 },
      goal: row.goal
    };
    expect(givenPosts(buildWorld(file))).toEqual(givenPosts(file));
  });

  it('fill the POSTS line, and leave other programs alone', () => {
    const program = 'import rfa_robot\nPOSTS = []\nx = 1\n';
    expect(withGivenPosts(program, [12, 5, 30])).toBe(
      'import rfa_robot\nPOSTS = [12, 5, 30]\nx = 1\n'
    );
    expect(withGivenPosts(program, null)).toBe(program);
    expect(withGivenPosts('x = 1\n', [1, 2, 3])).toBe('x = 1\n');
    expect(POSTS_LINE.test('  POSTS = []')).toBe(false);
  });
});

describe('a sorting level in the format and the link', () => {
  const known = (code: string | undefined, posts = true): NuggetKnown => ({
    folder: 'sort-it',
    worlds: new Map([
      ['row-one', { published: false, posts }],
      ['row-two', { published: false, posts: true }]
    ]),
    words: { nugget_sort_it_title: 'T', nugget_sort_it_goal: 'G', nugget_sort_it_tip: 'Tip' },
    start: { present: true, ...(code ? { code } : {}) },
    caps: () => []
  });
  const raw = {
    id: 'sort-it',
    tool: 'simulator',
    world: 'row-one',
    maps: ['row-two'],
    start: 'start',
    checks: [{ check: 'goal' }],
    short: 20,
    band: 'advanced',
    given_posts: true,
    status: 'in_review',
    ai_generated: true,
    reviewed_by: null
  };

  it('needs sorting worlds and a typed POSTS line, and not the map as well', () => {
    expect(nuggetProblems(raw, known('POSTS = []\n'))).toEqual([]);
    expect(nuggetProblems(raw, known('POSTS = []\n', false)).join()).toContain(
      "isn't a row of posts"
    );
    expect(nuggetProblems(raw, known('x = 1\n')).join()).toContain('"POSTS = []" line');
    expect(nuggetProblems(raw, known(undefined)).join()).toContain('"POSTS = []" line');
    expect(nuggetProblems({ ...raw, given_map: true }, known('POSTS = []\n')).join()).toContain(
      'the map or the posts, not both'
    );
  });

  it('the link says the posts are given, and reads back', () => {
    const p = nuggetParam({
      id: 'sort-it',
      short: 20,
      ticks: true,
      maps: ['row-two'],
      givenPosts: true
    });
    expect(p).toBe('sort-it~20~tp~row-two');
    expect(readNuggetParam(p, 'row-one')).toMatchObject({ givenPosts: true, ticks: true });
    expect(readNuggetParam(p, 'row-one')?.givenMap).toBeUndefined();
    expect(readNuggetParam('sort-it~20~tmp~row-two', 'row-one')).toBeNull();
  });

  it('the two sorting levels are in content/nuggets, checked, and their links give the posts', () => {
    expect(allNuggetProblems()).toEqual([]);
    const n = getNuggets().find((x) => x.id === 'line-up-the-posts');
    expect(n?.given_posts).toBe(true);
    expect(n && nuggetLink(n)).toContain(
      '&nugget=line-up-the-posts~20~sp~posts-by-the-dam~posts-by-the-hill'
    );
    expect(getNuggets().find((x) => x.id === 'six-posts')?.given_posts).toBe(true);
  });
});
