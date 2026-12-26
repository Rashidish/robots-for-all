import { describe, expect, it } from 'vitest';
import {
  addRun,
  blockCount,
  EMPTY,
  goalsReached,
  NUGGETS_KEY,
  nuggetParam,
  pythonLines,
  readNuggetParam,
  readResults,
  recordRun,
  starsOf
} from './progress';

const goals = { world: 'follow-the-line', maps: ['twisty-line', 'line-maze'], short: 8 };

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    }
  };
}

describe('Nugget stars (NG-3)', () => {
  it('gives the works star for every check passed on its own world, and the short star within budget', () => {
    const r = addRun(EMPTY, { world: 'follow-the-line', works: true, size: 6 }, goals);
    expect(goalsReached(r, goals)).toEqual({ works: true, short: true, everyMap: false });
    expect(starsOf(r, goals)).toBe(2);
    expect(r.best).toBe(6);
  });

  it('works but too long: one star; a shorter program later adds the short star', () => {
    let r = addRun(EMPTY, { world: 'follow-the-line', works: true, size: 12 }, goals);
    expect(starsOf(r, goals)).toBe(1);
    r = addRun(r, { world: 'follow-the-line', works: true, size: 8 }, goals);
    expect(r.short).toBe(true);
    expect(r.best).toBe(8);
    expect(r.tries).toBe(2);
  });

  it('the third star needs the goal reached on its own world and every other map', () => {
    let r = EMPTY;
    for (const world of ['follow-the-line', 'twisty-line'])
      r = addRun(r, { world, works: true, size: 6 }, goals);
    expect(goalsReached(r, goals).everyMap).toBe(false);
    r = addRun(r, { world: 'line-maze', works: true, size: 6 }, goals);
    expect(starsOf(r, goals)).toBe(3);
  });

  it('a run on another map never gives the works or short star, and other worlds count for nothing', () => {
    let r = addRun(EMPTY, { world: 'twisty-line', works: true, size: 1 }, goals);
    r = addRun(r, { world: 'open-floor', works: true, size: 1 }, goals);
    expect(r).toMatchObject({ works: false, short: false, maps: ['twisty-line'], best: null });
  });

  it('a failed run keeps what was reached (stars are never taken away)', () => {
    let r = addRun(EMPTY, { world: 'follow-the-line', works: true, size: 6 }, goals);
    r = addRun(r, { world: 'follow-the-line', works: false, size: 30 }, goals);
    expect(starsOf(r, goals)).toBe(2);
  });
});

describe('Nugget results on the phone (NG-2)', () => {
  it('keeps each run under its Nugget and reads it back', () => {
    const s = memory();
    recordRun(s, 'follow-the-line', { world: 'follow-the-line', works: true, size: 5 }, goals);
    recordRun(s, 'other', { world: 'x', works: false, size: 5 }, { ...goals, world: 'x' });
    expect(readResults(s)['follow-the-line']).toMatchObject({ tries: 1, works: true });
    expect(Object.keys(readResults(s))).toEqual(['follow-the-line', 'other']);
  });

  it('leaves out anything broken and works with no storage at all', () => {
    const s = memory();
    s.setItem(NUGGETS_KEY, JSON.stringify({ good: EMPTY, bad: { tries: 'x' } }));
    expect(Object.keys(readResults(s))).toEqual(['good']);
    s.setItem(NUGGETS_KEY, '{not json');
    expect(readResults(s)).toEqual({});
    expect(
      recordRun(null, 'a', { world: 'w', works: true, size: 1 }, { ...goals, world: 'w' }).works
    ).toBe(true);
  });

  it('counts typed Python by its lines, leaving out blank lines and comments', () => {
    expect(pythonLines('# go\nrobot.forward()\n\n  robot.stop()\n')).toBe(2);
  });
});

describe('the Nugget part of the editor link', () => {
  it('reads back what it wrote', () => {
    const n = { id: 'follow-the-line', short: 8, ticks: false, maps: ['twisty-line', 'line-maze'] };
    expect(nuggetParam(n)).toBe('follow-the-line~8~s~twisty-line~line-maze');
    expect(readNuggetParam(nuggetParam(n), 'follow-the-line')).toEqual({
      ...n,
      world: 'follow-the-line'
    });
  });

  it('refuses anything else', () => {
    for (const bad of ['', 'a~0~s~b', 'a~8~x~b', 'a~8~s', 'a~8~s~w', 'A~8~s~b', 'a~8~s~b~c~d~e'])
      expect(readNuggetParam(bad, 'w')).toBeNull();
  });
});

describe('a program’s size (the short star)', () => {
  it('counts every block, nested ones too', () => {
    const program = {
      version: 1,
      handlers: [
        { type: 'on_start', body: [{ type: 'show_icon', icon: 'HAPPY' }] },
        {
          type: 'forever',
          body: [{ type: 'x_drive', speed: { type: 'number', value: 60 } }]
        }
      ]
    };
    expect(blockCount(program)).toBe(5);
  });
});
