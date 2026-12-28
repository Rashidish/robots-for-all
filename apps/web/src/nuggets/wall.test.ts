import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { readBoard, WALL_ADJECTIVES, WALL_ANIMALS, wallName, type BoardRow } from './wall';

const t = (key: string) => (en as Record<string, string>)[key] ?? key;

const sql = readFileSync(
  new URL('../../../../packages/db/migrations/0540_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const listIn = (kind: string): string[] => {
  const m = new RegExp(`select '${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(sql);
  return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1] as string);
};

const row = (r: Partial<BoardRow>): BoardRow => ({
  place: null,
  adjective: null,
  animal: null,
  number: null,
  stars: null,
  me: false,
  taking_part: 0,
  ...r
});

describe('the wall of fame on screen (NG-e2a)', () => {
  it('keeps the same word list as the database, each word in content/i18n', () => {
    expect([...WALL_ADJECTIVES]).toEqual(listIn('adjective'));
    expect([...WALL_ANIMALS]).toEqual(listIn('animal'));
    for (const a of WALL_ADJECTIVES) expect(t(`nuggets_wall_adjective_${a}`)).not.toContain('_');
    for (const a of WALL_ANIMALS) expect(t(`nuggets_wall_animal_${a}`)).not.toContain('_');
  });

  it('names only from the word list', () => {
    expect(wallName(t, 'swift', 'rhino', 42)).toBe('Swift Rhino 42');
    expect(wallName(t, 'thabo', 'rhino', 42)).toBeNull();
    expect(wallName(t, 'swift', 'rhino', 100)).toBeNull();
    expect(wallName(t, 'swift', null, 4)).toBeNull();
  });

  it('shows the top rows by place and your own row last', () => {
    const board = readBoard(
      [
        row({ place: 2, adjective: 'bold', animal: 'kudu', number: 7, stars: 20, taking_part: 12 }),
        row({
          place: 1,
          adjective: 'swift',
          animal: 'lion',
          number: 3,
          stars: 25,
          taking_part: 12
        }),
        row({
          place: 14,
          adjective: 'busy',
          animal: 'zebra',
          number: 9,
          stars: 4,
          me: true,
          taking_part: 12
        })
      ],
      t
    );
    expect(board.small).toBe(false);
    expect(board.takingPart).toBe(12);
    expect(board.entries.map((e) => [e.place, e.name, e.me])).toEqual([
      [1, 'Swift Lion 3', false],
      [2, 'Bold Kudu 7', false],
      [14, 'Busy Zebra 9', true]
    ]);
  });

  it('shows no ranks on a small board, only how many take part (NG-38)', () => {
    expect(readBoard([row({ taking_part: 6 })], t)).toEqual({
      takingPart: 6,
      small: true,
      entries: []
    });
    const mine = readBoard([row({ stars: 5, me: true, taking_part: 4 })], t);
    expect(mine.entries).toEqual([
      { place: null, name: t('nuggets_wall_you'), stars: 5, me: true }
    ]);
  });

  it('leaves out a row whose name is not from the word list', () => {
    const board = readBoard(
      [row({ place: 1, adjective: 'thabo', animal: 'lion', number: 1, stars: 9, taking_part: 10 })],
      t
    );
    expect(board.entries).toEqual([]);
  });
});
