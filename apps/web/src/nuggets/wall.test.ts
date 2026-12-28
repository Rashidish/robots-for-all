import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import {
  boardView,
  randomWallName,
  readChildrenWall,
  readMyWall,
  readWallName,
  WALL_ADJECTIVES,
  WALL_ANIMALS,
  wallNameWords,
  type BoardRow
} from './wall';

const words = en as Record<string, string>;
const t = (k: string) => words[k] ?? k;

describe('the word list (NG-36)', () => {
  it('is the same as the database’s', () => {
    const sql = readFileSync(
      new URL('../../../../packages/db/migrations/0556_nuggets_wall.sql', import.meta.url),
      'utf8'
    );
    const list = (kind: string) => {
      const m = new RegExp(`select '${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(sql);
      return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
    };
    expect(list('adjective')).toEqual([...WALL_ADJECTIVES]);
    expect(list('animal')).toEqual([...WALL_ANIMALS]);
  });

  it('has its words in content/i18n', () => {
    for (const a of WALL_ADJECTIVES) expect(words[`nuggets_wall_adjective_${a}`]).toBeTruthy();
    for (const a of WALL_ANIMALS) expect(words[`nuggets_wall_animal_${a}`]).toBeTruthy();
    expect(wallNameWords({ adjective: 'swift', animal: 'rhino', number: 42 }, t)).toBe(
      'Swift Rhino 42'
    );
  });

  it('reads only whole names from the list', () => {
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 42 })).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    expect(readWallName({ adjective: 'thandi', animal: 'rhino', number: 42 })).toBeNull();
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 100 })).toBeNull();
    expect(readWallName({ adjective: null, animal: null, number: null })).toBeNull();
  });

  it('picks at random inside the list', () => {
    expect(randomWallName(() => 0)).toEqual({ adjective: 'swift', animal: 'rhino', number: 1 });
    expect(randomWallName(() => 0.9999)).toEqual({
      adjective: 'sunny',
      animal: 'tortoise',
      number: 99
    });
  });
});

describe('what the pages read', () => {
  it('the learner’s wall and boards', () => {
    expect(readMyWall(null)).toBeNull();
    expect(
      readMyWall({
        adjective: 'brave',
        animal: 'kudu',
        number: 7,
        boards: [{ class: 'c1', name: 'Grade 5A' }, { class: 3 }]
      })
    ).toEqual({
      name: { adjective: 'brave', animal: 'kudu', number: 7 },
      boards: [{ class: 'c1', name: 'Grade 5A' }]
    });
    expect(readMyWall({ adjective: null, animal: null, number: null, boards: [] })).toEqual({
      name: null,
      boards: []
    });
  });

  it('the parent’s children', () => {
    expect(
      readChildrenWall([
        { learner: 'l1', nickname: 'Sipho', adjective: null, hidden: true },
        { learner: 'l2', nickname: 'Ayanda', adjective: 'bold', animal: 'lion', number: 3 },
        { nickname: 'no id' }
      ])
    ).toEqual([
      { learner: 'l1', nickname: 'Sipho', name: null, hidden: true },
      {
        learner: 'l2',
        nickname: 'Ayanda',
        name: { adjective: 'bold', animal: 'lion', number: 3 },
        hidden: false
      }
    ]);
    expect(readChildrenWall(null)).toEqual([]);
  });
});

const row = (place: number | null, stars: number | null, me = false, n = 12): BoardRow => ({
  place,
  adjective: stars === null ? null : 'swift',
  animal: stars === null ? null : 'rhino',
  number: stars === null ? null : (place ?? 1),
  stars,
  me,
  taking_part: n
});

describe('a board (NG-35, NG-38)', () => {
  it('under 10 people: only how many take part, and your own stars', () => {
    expect(boardView([row(null, null, false, 9)])).toEqual({
      small: true,
      takingPart: 9,
      mine: null
    });
    expect(boardView([row(null, 4, true, 9)])).toMatchObject({
      small: true,
      takingPart: 9,
      mine: { place: null, stars: 4, me: true }
    });
  });

  it('10 or more: the top 10 in order, and your row below them when you’re further down', () => {
    const top = Array.from({ length: 10 }, (_, i) => row(i + 1, 20 - i));
    const view = boardView([...top.slice(3), ...top.slice(0, 3), row(12, 2, true)]);
    expect(view.small).toBe(false);
    if (view.small) return;
    expect(view.lines.map((l) => l.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(view.mine).toMatchObject({ place: 12, stars: 2, me: true });
    const inTop = boardView([...top.slice(0, 9), row(4, 17, true)]);
    if (inTop.small) throw new Error('small');
    expect(inTop.mine).toBeNull();
    expect(inTop.lines.filter((l) => l.me)).toEqual([expect.objectContaining({ place: 4 })]);
  });
});
