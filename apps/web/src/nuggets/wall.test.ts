// The wall of fame on screen (nuggets NG-e2b): the word list is the database's (migration 0556),
// every word is in content/i18n, and a board is read the way NG-35 and NG-38 say.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOARD_CHOICES,
  boardChoice,
  scoreWords,
  boardProblem,
  randomWallName,
  readBoard,
  readMyBoards,
  readWallName,
  WALL_ADJECTIVES,
  WALL_ANIMALS,
  wallNameWords
} from './wall';

const migration = readFileSync(
  new URL('../../../../packages/db/migrations/0556_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const en = JSON.parse(
  readFileSync(new URL('../../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

const listIn = (kind: string) => {
  const m = new RegExp(`select '${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(migration);
  return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
};

describe('wall names (NG-36)', () => {
  it('uses the database word list, in the same order', () => {
    expect([...WALL_ADJECTIVES]).toEqual(listIn('adjective'));
    expect([...WALL_ANIMALS]).toEqual(listIn('animal'));
  });

  it('has every word in English', () => {
    for (const a of WALL_ADJECTIVES) expect(en[`nuggets_wall_adjective_${a}`]).toBeTruthy();
    for (const a of WALL_ANIMALS) expect(en[`nuggets_wall_animal_${a}`]).toBeTruthy();
  });

  it('reads a whole wall name only', () => {
    expect(readWallName('swift', 'rhino', 42)).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    for (const bad of [
      ['swift', 'dragon', 42],
      ['Swift', 'rhino', 42],
      ['swift', 'rhino', 0],
      ['swift', 'rhino', 100],
      ['swift', 'rhino', 4.5],
      [null, null, null]
    ])
      expect(readWallName(bad[0], bad[1], bad[2])).toBeNull();
  });

  it('says a wall name in the page language', () => {
    const t = (k: string) => en[k] ?? k;
    expect(wallNameWords({ adjective: 'swift', animal: 'rhino', number: 42 }, t)).toBe(
      'Swift Rhino 42'
    );
  });

  it('picks a name from the list with a number from 1 to 99', () => {
    expect(randomWallName(() => 0)).toEqual({ adjective: 'swift', animal: 'rhino', number: 1 });
    expect(randomWallName(() => 0.999999)).toEqual({
      adjective: 'sunny',
      animal: 'tortoise',
      number: 99
    });
  });
});

const row = (place: number | null, adjective: string, stars: number, n: number, me = false) => ({
  place,
  adjective,
  animal: 'rhino',
  number: place ?? 1,
  stars,
  me,
  taking_part: n
});

describe('a class board (NG-35, NG-38)', () => {
  it('shows only how many take part when fewer than 10 are on it', () => {
    expect(
      readBoard([
        {
          place: null,
          adjective: null,
          animal: null,
          number: null,
          stars: null,
          me: false,
          taking_part: 4
        }
      ])
    ).toEqual({ takingPart: 4, small: true, top: [], mine: null });
  });

  it('keeps your own stars on a small board, with no place', () => {
    const view = readBoard([row(null, 'brave', 5, 3, true)]);
    expect(view.small).toBe(true);
    expect(view.mine).toEqual({
      place: null,
      name: { adjective: 'brave', animal: 'rhino', number: 1 },
      score: 5,
      me: true
    });
  });

  it('shows the top 10 by place and your own row apart', () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) => row(i + 1, 'swift', 20 - i, 14)),
      row(13, 'bold', 3, 14, true)
    ].reverse();
    const view = readBoard(rows);
    expect(view.small).toBe(false);
    expect(view.top.map((e) => e.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(view.mine).toMatchObject({ place: 13, score: 3, me: true });
  });

  it('leaves out rows that are broken', () => {
    expect(readBoard('nope')).toEqual({ takingPart: 0, small: true, top: [], mine: null });
    const view = readBoard([
      ...Array.from({ length: 10 }, (_, i) => row(i + 1, 'swift', 10, 10)),
      { ...row(2, 'dragonish', 9, 10) }
    ]);
    expect(view.top).toHaveLength(10);
  });

  it('reads the new score and the old stars alike', () => {
    const view = readBoard([{ ...row(null, 'brave', 0, 3, true), stars: undefined, score: 4 }]);
    expect(view.mine?.score).toBe(4);
  });

  it('reads the boards a learner may open', () => {
    expect(
      readMyBoards([{ class_id: 'a', class_name: 'Grade 5A' }, { class_id: 1 }, null])
    ).toEqual([{ class_id: 'a', class_name: 'Grade 5A' }]);
  });
});

describe('ways and time views (NG-32, NG-33)', () => {
  it('offers most stars for all time, this week and this term, shortest, most improved and fastest', () => {
    expect(BOARD_CHOICES.map((c) => c.id)).toEqual([
      'stars-all',
      'stars-week',
      'stars-term',
      'shortest-all',
      'improved-term',
      'fastest-week'
    ]);
    expect(BOARD_CHOICES.filter((c) => c.way === 'fastest').map((c) => c.time)).toEqual(['week']);
    expect(BOARD_CHOICES.filter((c) => c.way === 'shortest').map((c) => c.time)).toEqual(['all']);
    expect(boardChoice('improved-term')).toEqual({
      id: 'improved-term',
      way: 'improved',
      time: 'term'
    });
    expect(boardChoice('nope').id).toBe('stars-all');
  });

  it('shows a fastest time in seconds and other scores as counts (NG-e3b)', () => {
    expect(scoreWords('fastest', 31540)).toBe('31.5');
    expect(scoreWords('stars', 12)).toBe('12');
  });

  it('tells a switched-off wall and a class with no term dates from other problems', () => {
    expect(boardProblem(new Error('the wall of fame is switched off here'))).toBe('off');
    expect(boardProblem(new Error('no term dates are set for this class'))).toBe('no-term');
    expect(boardProblem(new Error('500'))).toBe('error');
  });
});
