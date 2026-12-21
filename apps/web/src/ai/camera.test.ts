import { describe, expect, it } from 'vitest';
import { FEATURES, hasFace, HUES, middleSquare, pictureFeatures, SIZE } from './camera';

/** A SIZE by SIZE picture from a colour for each pixel. */
const picture = (colour: (x: number, y: number) => [number, number, number]) => {
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = colour(x, y);
      out.set([r, g, b, 255], (y * SIZE + x) * 4);
    }
  return out;
};
const EDGE_AT = HUES + 4 + 36;

describe('the camera trainer’s numbers (AI-13)', () => {
  it('gives the same count of numbers, all finite and small, for any picture', () => {
    for (const p of [
      picture(() => [0, 0, 0]),
      picture(() => [255, 255, 255]),
      picture((x, y) => [x * 5, y * 5, 128])
    ]) {
      const f = pictureFeatures(p);
      expect(f).toHaveLength(FEATURES);
      expect(FEATURES).toBeLessThanOrEqual(64); // a program's model holds at most 64 numbers
      expect(f.every((x) => Number.isFinite(x) && Math.abs(x) <= 1.0001)).toBe(true);
    }
  });

  it('tells colours apart', () => {
    const red = pictureFeatures(picture(() => [220, 30, 30]));
    const blue = pictureFeatures(picture(() => [30, 30, 220]));
    const top = (f: number[]) => f.slice(0, HUES).indexOf(Math.max(...f.slice(0, HUES)));
    expect(top(red)).toBe(0);
    expect(top(blue)).toBe(8);
  });

  it('tells which way edges run', () => {
    const upright = pictureFeatures(picture((x) => (x % 8 < 4 ? [0, 0, 0] : [255, 255, 255])));
    const flat = pictureFeatures(picture((_, y) => (y % 8 < 4 ? [0, 0, 0] : [255, 255, 255])));
    const dirs = (f: number[]) => f.slice(EDGE_AT, EDGE_AT + 8);
    const peak = (f: number[]) => dirs(f).indexOf(Math.max(...dirs(f)));
    expect(peak(upright)).not.toBe(peak(flat));
    expect(Math.abs(peak(upright) - peak(flat))).toBe(4);
  });

  it('leaves a picture out for a face of any real size', () => {
    expect(hasFace([], 640, 480)).toBe(false);
    expect(hasFace([{ w: 15, h: 15 }], 640, 480)).toBe(false); // a speck, 3% of the short side
    expect(hasFace([{ w: 24, h: 24 }], 640, 480)).toBe(true);
    expect(
      hasFace(
        [
          { w: 10, h: 10 },
          { w: 200, h: 220 }
        ],
        640,
        480
      )
    ).toBe(true);
  });

  it('cuts the middle square', () => {
    expect(middleSquare(640, 480)).toEqual({ x: 80, y: 0, side: 480 });
    expect(middleSquare(480, 640)).toEqual({ x: 0, y: 80, side: 480 });
  });
});
