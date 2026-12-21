import { describe, expect, it } from 'vitest';
import { iconFile } from '../brand-icons';
import { isJuniorLesson, JUNIOR_TILES, juniorTiles, tapAction } from './tab';

const counts = { code: 9, stories: 8, build: 6, parts: 8, safe: 0, badges: 0, ai: 2 };

describe('the Junior tab (junior-tab JT-1, JT-4)', () => {
  it('has its tiles in the spec order, each with a brand icon', () => {
    const tiles = juniorTiles(counts, true, true);
    expect(tiles.map((t) => t.id)).toEqual([...JUNIOR_TILES]);
    for (const t of tiles) expect(iconFile(t.icon)).toBeTruthy();
    expect(tiles.find((t) => t.id === 'build')?.count).toBe(6);
  });

  it('shows Junior AI only when the AI Lab is on too (AI-23)', () => {
    expect(juniorTiles(counts, true).map((t) => t.id)).not.toContain('ai');
    expect(juniorTiles(counts, true, true).map((t) => t.id)).toContain('ai');
  });

  it('leaves Stories out when its switch is off', () => {
    expect(juniorTiles(counts, false).map((t) => t.id)).not.toContain('stories');
  });

  it('reads the Junior mark from the lesson phase (JT-3)', () => {
    expect(isJuniorLesson({ phase: 0 })).toBe(true);
    expect(isJuniorLesson({ phase: 1 })).toBe(false);
  });

  it('speaks on the first tap and opens on the second', () => {
    expect(tapAction(null, 'code', false, true)).toBe('speak');
    expect(tapAction('code', 'code', false, true)).toBe('open');
    // Another tile ready does not open this one.
    expect(tapAction('build', 'code', false, true)).toBe('speak');
  });

  it('opens at once from a keyboard, or when the phone can say nothing', () => {
    expect(tapAction(null, 'code', true, true)).toBe('open');
    expect(tapAction(null, 'code', false, false)).toBe('open');
  });
});
