import { describe, expect, it } from 'vitest';
import { layout, pictureName, WIDTH } from './badge-picture';

const b = (id: string) => ({ id, name: id, date: '1/12/2026' });

describe('the badge wall picture (BW-4)', () => {
  it('three to a row, growing downwards', () => {
    const { width, height, cells } = layout([b('a'), b('b'), b('c'), b('d')]);
    expect(width).toBe(WIDTH);
    expect(cells[0]?.y).toBe(cells[2]?.y);
    expect(cells[3]?.y).toBeGreaterThan(cells[0]?.y ?? 0);
    expect(cells[3]?.x).toBe(cells[0]?.x);
    expect(height).toBeGreaterThan(layout([b('a')]).height);
  });

  it('every badge sits inside the picture', () => {
    const { width, cells } = layout(['a', 'b', 'c'].map(b));
    for (const c of cells) expect(c.x > 0 && c.x < width).toBe(true);
  });

  it('a file name with no strange characters', () => {
    expect(pictureName('Thandi R')).toBe('thandi-r-badge-wall.png');
    expect(pictureName('✨')).toBe('badges-badge-wall.png');
  });
});
