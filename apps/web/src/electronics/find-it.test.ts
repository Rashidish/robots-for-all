import { describe, expect, it } from 'vitest';
import { findAnswer } from './find-it';

describe('Find it (MB-3)', () => {
  it('ticks the right part, moves on, and finishes on the last question', () => {
    expect(findAnswer([9, 6, 13], 0, 9)).toBe('right');
    expect(findAnswer([9, 6, 13], 0, 6)).toBe('wrong');
    expect(findAnswer([9, 6, 13], 1, 6)).toBe('right');
    expect(findAnswer([9, 6, 13], 2, 13)).toBe('done');
    expect(findAnswer([9], 0, 9)).toBe('done');
  });
});
