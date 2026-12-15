import { describe, expect, it } from 'vitest';
import { posterSheets } from './poster-count';

describe('badge posters in paper use (BW-7)', () => {
  it('counts an A4 poster as one sheet and an A3 poster as two', () => {
    expect(posterSheets('A4')).toBe(1);
    expect(posterSheets('A3')).toBe(2);
  });
});
