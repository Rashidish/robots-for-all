import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import {
  randomWallName,
  readWallName,
  WALL_ADJECTIVES,
  WALL_ANIMALS,
  wallNameText,
  wallWordsFor
} from './wall-words';
import { m } from '../i18n';

const migration = readFileSync(
  new URL('../../../../packages/db/migrations/0529_nuggets_wall.sql', import.meta.url),
  'utf8'
);
const listIn = (kind: string): string[] => {
  const m = new RegExp(`'${kind}', w from unnest\\(array\\[([^\\]]+)\\]`).exec(migration);
  return [...(m?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((x) => x[1] as string);
};

describe('wall words (NG-36)', () => {
  it('are the same ids, in the same order, as the database word list', () => {
    expect(listIn('adjective')).toEqual([...WALL_ADJECTIVES]);
    expect(listIn('animal')).toEqual([...WALL_ANIMALS]);
  });

  it('each have an English word', () => {
    const keys = Object.keys(en);
    const missing = [
      ...WALL_ADJECTIVES.map((id) => `nuggets_wall_adjective_${id}`),
      ...WALL_ANIMALS.map((id) => `nuggets_wall_animal_${id}`)
    ].filter((k) => !keys.includes(k));
    expect(missing).toEqual([]);
  });

  it('read only names from the list with a number 1 to 99', () => {
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 42 })).toEqual({
      adjective: 'swift',
      animal: 'rhino',
      number: 42
    });
    expect(readWallName({ adjective: 'sipho', animal: 'rhino', number: 42 })).toBeNull();
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 100 })).toBeNull();
    expect(readWallName({ adjective: 'swift', animal: 'rhino', number: 4.5 })).toBeNull();
    expect(readWallName(null)).toBeNull();
  });

  it('say a name in the page language and pick a random one from the list', () => {
    const words = wallWordsFor(
      m as unknown as Record<string, (() => string) | undefined>,
      m.nuggets_wall_name_pattern({
        adjective: '{adjective}',
        animal: '{animal}',
        number: '{number}'
      })
    );
    expect(wallNameText({ adjective: 'swift', animal: 'rhino', number: 42 }, words)).toBe(
      'Swift Rhino 42'
    );
    const n = randomWallName(() => 0.999);
    expect(n).toEqual({ adjective: 'sunny', animal: 'tortoise', number: 99 });
    expect(randomWallName(() => 0)).toEqual({ adjective: 'swift', animal: 'rhino', number: 1 });
  });
});
