// Nuggets NG-e2a: wall names from the word list and the class board's rows (NG-35, NG-36, NG-38).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  WALL_ADJECTIVES,
  WALL_ANIMALS,
  boardOf,
  randomWallName,
  wallNameOf,
  wallNameText
} from './wall';

const sql = readFileSync(
  new URL('../../../../packages/db/migrations/0537_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const en = JSON.parse(
  readFileSync(new URL('../../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

describe('the word list', () => {
  it('is the same as the database’s', () => {
    for (const w of [...WALL_ADJECTIVES, ...WALL_ANIMALS]) expect(sql).toContain(`'${w}'`);
    const listed = (kind: string) =>
      [
        ...(
          sql.match(new RegExp(`'${kind}', w from unnest\\(array\\[([^\\]]+)\\]`))?.[1] ?? ''
        ).matchAll(/'([a-z]+)'/g)
      ].map((m) => m[1]);
    expect(listed('adjective')).toEqual([...WALL_ADJECTIVES]);
    expect(listed('animal')).toEqual([...WALL_ANIMALS]);
  });

  it('has its words in content/i18n', () => {
    for (const w of WALL_ADJECTIVES) expect(en[`nuggets_wall_adjective_${w}`]).toBeTruthy();
    for (const w of WALL_ANIMALS) expect(en[`nuggets_wall_animal_${w}`]).toBeTruthy();
  });

  it('takes only whole names from the list', () => {
    expect(wallNameOf('swift', 'rhino', 42)).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    expect(wallNameOf('sipho', 'rhino', 42)).toBeNull();
    expect(wallNameOf('swift', 'cat', 42)).toBeNull();
    expect(wallNameOf('swift', 'rhino', 0)).toBeNull();
    expect(wallNameOf('swift', 'rhino', 100)).toBeNull();
    expect(wallNameOf('swift', 'rhino', 4.5)).toBeNull();
    expect(wallNameOf(null, null, null)).toBeNull();
  });

  it('picks a random name from the list, 1 to 99', () => {
    expect(randomWallName(() => 0)).toEqual({ adjective: 'swift', animal: 'rhino', number: 1 });
    expect(randomWallName(() => 0.9999)).toEqual({
      adjective: 'sunny',
      animal: 'tortoise',
      number: 99
    });
  });

  it('shows the words in the page’s language', () => {
    expect(wallNameText({ adjective: 'swift', animal: 'rhino', number: 42 }, en)).toBe(
      'Swift Rhino 42'
    );
  });
});

const row = (place: number | null, adjective: string, stars: number, me = false, n = 12) => ({
  place,
  adjective,
  animal: 'rhino',
  number: 7,
  stars,
  me,
  taking_part: n
});

describe('a class board', () => {
  it('under 10 people: only how many take part and your own stars, no ranks (NG-38)', () => {
    const b = boardOf([{ ...row(null, 'swift', 5, true, 4) }]);
    expect(b).toEqual({
      takingPart: 4,
      ranked: false,
      top: [],
      mine: {
        place: null,
        name: { adjective: 'swift', animal: 'rhino', number: 7 },
        stars: 5,
        me: true
      }
    });
    expect(
      boardOf([
        {
          place: null,
          adjective: null,
          animal: null,
          number: null,
          stars: null,
          me: false,
          taking_part: 3
        }
      ])
    ).toEqual({ takingPart: 3, ranked: false, top: [], mine: null });
  });

  it('10 or more: the top 10 in order and your place (NG-35)', () => {
    const rows = [row(2, 'brave', 9), row(1, 'swift', 10), row(11, 'bold', 3, true)];
    const b = boardOf(rows);
    expect(b.ranked).toBe(true);
    expect(b.top.map((r) => r.place)).toEqual([1, 2]);
    expect(b.mine?.place).toBe(11);
  });

  it('leaves out broken rows and rows without a wall name', () => {
    const b = boardOf([row(1, 'sipho', 10), 'x', null, row(2, 'brave', 0), row(3, 'bold', 4)]);
    expect(b.top.map((r) => r.place)).toEqual([3]);
    expect(boardOf(null)).toEqual({ takingPart: 0, ranked: false, top: [], mine: null });
  });
});

describe('calls through /db/', () => {
  it('sends the learner’s own session and the word ids only', async () => {
    const { saveWallName, fetchMyBoards } = await import('./wall');
    const calls: { url: string; init: RequestInit }[] = [];
    const doFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        url.includes('my_nuggets_boards')
          ? JSON.stringify([{ class_id: 'c1', name: '5A' }, { x: 1 }])
          : '',
        { status: 200 }
      );
    }) as unknown as typeof fetch;
    await saveWallName(doFetch, 'tok', 'L1', { adjective: 'swift', animal: 'rhino', number: 42 });
    expect(calls[0]?.url).toBe('/db/rest/v1/rpc/set_nuggets_wall_name');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      p_learner: 'L1',
      p_adjective: 'swift',
      p_animal: 'rhino',
      p_number: 42
    });
    expect((calls[0]?.init.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    expect(await fetchMyBoards(doFetch, 'tok')).toEqual([{ id: 'c1', name: '5A' }]);
  });

  it('a refused call throws, so the page can say so', async () => {
    const { fetchBoard } = await import('./wall');
    const doFetch = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
    await expect(fetchBoard(doFetch, 'tok', 'c1')).rejects.toThrow('403');
  });
});
