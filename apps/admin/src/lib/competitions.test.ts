import { describe, expect, it } from 'vitest';
import { contentIds, officialArgs, saLocal, saTime } from './competitions';

const worlds = new Set(['rhino-patrol', 'bump-maze']);
const seasons = new Set(['season-1']);
const form = (o: Record<string, string | string[]> = {}) => {
  const f = new FormData();
  const all: Record<string, string | string[]> = {
    name: 'National Maze Day',
    description: 'Open to every learner.',
    format: 'maze_day',
    world: 'bump-maze',
    brackets: ['R-3', '4-6'],
    opens: '2026-12-10T09:00',
    closes: '2026-12-10T15:00',
    team_min: '1',
    team_max: '1',
    attempts: '3',
    ...o
  };
  for (const [k, v] of Object.entries(all))
    for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

describe('official competition form (CP-1)', () => {
  it('turns a good form into the database call, in South African time', () => {
    const r = officialArgs(form(), worlds, seasons);
    expect(r).toEqual({
      args: expect.objectContaining({
        p_id: null,
        p_name: 'National Maze Day',
        p_format: 'maze_day',
        p_world: 'bump-maze',
        p_brackets: ['R-3', '4-6'],
        p_opens: '2026-12-10T09:00:00+02:00',
        p_max_attempts: 3
      })
    });
  });
  it('lists every problem', () => {
    const r = officialArgs(
      form({
        name: 'X',
        format: 'season_run',
        world: 'bump-maze',
        brackets: [],
        closes: '2026-12-09T09:00',
        team_min: '3',
        team_max: '2',
        attempts: '0'
      }),
      worlds,
      seasons
    );
    expect('problems' in r && r.problems).toEqual([
      'A name has 3 to 80 letters.',
      'Choose a season.',
      'Choose at least one bracket.',
      'It must open before it closes.',
      'Team size is 1 to 4, the smallest no bigger than the largest.',
      'Tries are 1 to 20.'
    ]);
  });
  it('a real-robot event needs no world', () => {
    const r = officialArgs(form({ format: 'robot_timed', world: '' }), worlds, seasons);
    expect('args' in r && r.args.p_world).toBeNull();
  });
  it('reads South African times both ways', () => {
    expect(saTime('2026-12-10T09:00')).toBe('2026-12-10T09:00:00+02:00');
    expect(saTime('tomorrow')).toBeNull();
    expect(saLocal('2026-12-10T07:00:00Z')).toBe('2026-12-10T09:00');
  });
  it('finds worlds and seasons from the English words', () => {
    const { worlds: w, seasons: s } = contentIds({
      world_rhino_patrol_name: 'Rhino patrol',
      season_season_1_name: 'Season 1',
      world_intro: 'not a name'
    });
    expect([...w]).toEqual([['rhino-patrol', 'Rhino patrol']]);
    expect([...s]).toEqual([['season-1', 'Season 1']]);
  });
});
