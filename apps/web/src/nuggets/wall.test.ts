import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { randomWallName, WALL_ADJECTIVES, WALL_ANIMALS, wallName, wallNameText } from './wall';

const sql = readFileSync(
  new URL('../../../../packages/db/migrations/0540_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const words = (kind: string): string[] => {
  const m = new RegExp(`select '${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(sql);
  return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1] as string);
};
const messages = en as Record<string, string>;

describe('wall names (NG-36)', () => {
  it('uses the same word list as the database', () => {
    expect([...WALL_ADJECTIVES]).toEqual(words('adjective'));
    expect([...WALL_ANIMALS]).toEqual(words('animal'));
  });

  it('has the words of every id in content/i18n', () => {
    for (const a of WALL_ADJECTIVES) expect(messages[`nuggets_wall_adjective_${a}`]).toBeTruthy();
    for (const a of WALL_ANIMALS) expect(messages[`nuggets_wall_animal_${a}`]).toBeTruthy();
  });

  it('takes only words from the list and a number 1–99', () => {
    expect(wallName({ adjective: 'swift', animal: 'rhino', number: 42 })).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    expect(wallName({ adjective: 'Thabo', animal: 'rhino', number: 42 })).toBeNull();
    expect(wallName({ adjective: 'swift', animal: 'school', number: 42 })).toBeNull();
    expect(wallName({ adjective: 'swift', animal: 'rhino', number: 100 })).toBeNull();
    expect(wallName({ adjective: 'swift', animal: 'rhino', number: 0 })).toBeNull();
    expect(wallName({ adjective: null, animal: null, number: null })).toBeNull();
  });

  it('says the name in words and picks a random one from the list', () => {
    const t = (k: string) => messages[k] ?? k;
    expect(wallNameText({ adjective: 'swift', animal: 'rhino', number: 42 }, t)).toBe(
      'Swift Rhino 42'
    );
    for (const r of [0, 0.5, 0.999999]) expect(wallName(randomWallName(() => r))).not.toBeNull();
  });
});
