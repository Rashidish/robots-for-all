import { describe, expect, it } from 'vitest';
import { capPhotos, photoLimitFrom } from './photo-cap';

describe('photos per hand-in on the phone (MOD-g4bi)', () => {
  const asked = { min: 3, max: 4, shots: ['whole', 'mechanism', 'side'] };

  it('keeps the lesson’s photos when the limit allows them, or is unknown', () => {
    expect(capPhotos(asked, 5)).toBe(asked);
    expect(capPhotos(asked, 4)).toBe(asked);
    expect(capPhotos(asked, null)).toBe(asked);
    expect(capPhotos(null, 2)).toBeNull();
  });

  it('a tighter limit lowers the most and the least, keeping the first shots', () => {
    expect(capPhotos(asked, 2)).toEqual({ min: 2, max: 2, shots: ['whole', 'mechanism'] });
    expect(capPhotos({ min: 0, max: 5, shots: [] }, 1)).toEqual({ min: 0, max: 1, shots: [] });
  });

  it('reads only a whole number from 1 to 5', () => {
    expect(photoLimitFrom([{ max_photos: 2 }])).toBe(2);
    expect(photoLimitFrom({ max_photos: 5 })).toBe(5);
    expect(photoLimitFrom([{ max_photos: 0 }])).toBeNull();
    expect(photoLimitFrom([{ max_photos: '3' }])).toBeNull();
    expect(photoLimitFrom([])).toBeNull();
    expect(photoLimitFrom(null)).toBeNull();
  });
});
