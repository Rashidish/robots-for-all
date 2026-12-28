import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  WALL_ADJECTIVES,
  WALL_ANIMALS,
  boardLines,
  randomWallName,
  readBoard,
  readWallName,
  wallNameText,
  type BoardRow
} from './wall';

const sql = readFileSync(
  new URL('../../../../packages/db/migrations/0551_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const en = JSON.parse(
  readFileSync(new URL('../../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

const listIn = (kind: string): string[] => {
  const m = new RegExp(`select '${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(sql);
  return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1] as string);
};

const row = (o: Partial<BoardRow>): BoardRow => ({
  place: null,
  adjective: null,
  animal: null,
  number: null,
  stars: null,
  me: false,
  taking_part: 0,
  ...o
});

describe('the word list (NG-36)', () => {
  it("is the same as the database's, and every word has English", () => {
    expect([...WALL_ADJECTIVES]).toEqual(listIn('adjective'));
    expect([...WALL_ANIMALS]).toEqual(listIn('animal'));
    for (const a of WALL_ADJECTIVES) expect(en[`nuggets_wall_adjective_${a}`]).toBeTruthy();
    for (const a of WALL_ANIMALS) expect(en[`nuggets_wall_animal_${a}`]).toBeTruthy();
  });

  it('reads a name only from the list, and writes it in words', () => {
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 42 })).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    expect(readWallName({ adjective: 'thandi', animal: 'rhino', number: 4 })).toBeNull();
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 100 })).toBeNull();
    expect(readWallName({ adjective: null, animal: null, number: null })).toBeNull();
    expect(
      wallNameText({ adjective: 'swift', animal: 'rhino', number: 42 }, (k) => en[k] ?? k)
    ).toBe('Swift Rhino 42');
  });

  it('starts the picker from a name in the list', () => {
    expect(readWallName(randomWallName(() => 0.999))).not.toBeNull();
    expect(randomWallName(() => 0)).toEqual({ adjective: 'swift', animal: 'rhino', number: 1 });
  });
});

describe('a class board (NG-35, NG-38)', () => {
  const top = Array.from({ length: 10 }, (_, i) =>
    row({
      place: i + 1,
      adjective: 'brave',
      animal: 'kudu',
      number: i + 1,
      stars: 20 - i,
      taking_part: 14
    })
  );

  it('small: no ranks and nobody else, only taking part and your stars', () => {
    const b = readBoard([
      row({ adjective: 'swift', animal: 'rhino', number: 3, stars: 4, me: true, taking_part: 6 })
    ]);
    expect(b).toMatchObject({ small: true, takingPart: 6, top: [] });
    expect(b.mine).toEqual({
      place: null,
      name: { adjective: 'swift', animal: 'rhino', number: 3 },
      stars: 4,
      me: true
    });
    expect(readBoard([row({ taking_part: 3 })])).toEqual({
      takingPart: 3,
      small: true,
      top: [],
      mine: null
    });
  });

  it('10 or more: the top 10, and your own line after them when further down', () => {
    const b = readBoard([
      ...top,
      row({
        place: 13,
        adjective: 'swift',
        animal: 'rhino',
        number: 9,
        stars: 2,
        me: true,
        taking_part: 14
      })
    ]);
    expect(b.top.map((l) => l.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const { lines, after } = boardLines(b);
    expect(lines).toHaveLength(10);
    expect(after).toMatchObject({ place: 13, me: true });
  });

  it('your own line sits in its place when you are in the top 10', () => {
    const b = readBoard([
      ...top.slice(0, 9).map((r) => (r.place && r.place >= 3 ? { ...r, place: r.place + 1 } : r)),
      row({
        place: 3,
        adjective: 'swift',
        animal: 'rhino',
        number: 9,
        stars: 18,
        me: true,
        taking_part: 14
      })
    ]);
    const { lines, after } = boardLines(b);
    expect(after).toBeNull();
    expect(lines.map((l) => l.me)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false
    ]);
  });

  it('leaves out odd rows', () => {
    expect(readBoard('nope')).toEqual({ takingPart: 0, small: true, top: [], mine: null });
  });
});
