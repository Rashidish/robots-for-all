// Junior picture names (access AP-12, AP-c2): the site draws the same pictures, in the same order,
// as the database makes picture names from (migration 0398).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAME_PICTURES, PIN_PICTURES, pictureNameParts } from './sessions';

const migration = readFileSync(
  new URL('../../../../packages/db/migrations/0398_picture_names.sql', import.meta.url),
  'utf8'
);

describe('picture names (AP-c2)', () => {
  it('uses the database list of pictures, none of them a PIN picture', () => {
    const list = /picture_name_pictures\(\)[\s\S]*?array\[([^\]]+)\]/.exec(migration)?.[1] ?? '';
    const ids = [...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(NAME_PICTURES.map((p) => p.id)).toEqual(ids);
    const pins = new Set<string>(PIN_PICTURES.map((p) => p.id));
    expect(NAME_PICTURES.filter((p) => pins.has(p.id))).toEqual([]);
  });

  it('reads a picture name into its pictures and numbers', () => {
    expect(pictureNameParts('owl-frog-0042')).toEqual({
      first: { id: 'owl', emoji: '🦉' },
      second: { id: 'frog', emoji: '🐸' },
      digits: '0042'
    });
    for (const bad of ['owl-dragon-0042', 'owl-frog-42', 'Owl-frog-0042', ''])
      expect(pictureNameParts(bad)).toBeNull();
  });
});
