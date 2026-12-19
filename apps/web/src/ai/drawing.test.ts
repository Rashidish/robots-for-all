import { describe, expect, it } from 'vitest';
import { DRAWING_FEATURES, POINTS, drawingFeatures, resample, type Point } from './drawing';
import { guess, train, type Sample } from './model';

/** A circle drawn from a start angle, with a small wobble so no two are the same. */
function circle(cx: number, cy: number, r: number, wobble: number): Point[] {
  return Array.from({ length: 40 }, (_, i) => {
    const a = (i / 39) * Math.PI * 2;
    const rr = r * (1 + Math.sin(i * 3 + wobble) * 0.05);
    return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) };
  });
}

/** A zig-zag across, like a lightning bolt on its side. */
function zigzag(x: number, y: number, w: number, wobble: number): Point[] {
  return Array.from({ length: 5 }, (_, i) => ({
    x: x + (i / 4) * w,
    y: y + (i % 2 ? w / 3 : 0) + Math.sin(i + wobble) * 2
  }));
}

describe('the drawing trainer’s numbers (AI-8)', () => {
  it('spaces points evenly along the path', () => {
    const pts = resample([
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 }
      ]
    ]);
    expect(pts).toHaveLength(POINTS);
    expect(pts[1]?.x).toBeCloseTo(2);
    expect(pts.at(-1)?.x).toBeCloseTo(30);
  });

  it('gives the same numbers for a shape wherever and however big it is drawn', () => {
    const small = drawingFeatures([circle(50, 50, 20, 0)]);
    const big = drawingFeatures([circle(200, 120, 90, 0)]);
    expect(small).toHaveLength(DRAWING_FEATURES);
    small?.forEach((v, i) => expect(v).toBeCloseTo(big?.[i] ?? NaN, 5));
  });

  it('a tap or a dot is not a drawing', () => {
    expect(drawingFeatures([[{ x: 1, y: 1 }]])).toBeNull();
    expect(
      drawingFeatures([
        [
          { x: 5, y: 5 },
          { x: 5, y: 5 },
          { x: 5, y: 5 }
        ]
      ])
    ).toBeNull();
  });

  it('a model trained on five circles and five zig-zags tells a new one apart', () => {
    const classes = [
      { id: 'c1', name: 'circle', picture: 'SQUARE' },
      { id: 'c2', name: 'zig-zag', picture: 'ARROW_E' }
    ];
    const samples: Sample[] = [0, 1, 2, 3, 4].flatMap((k) => [
      { classId: 'c1', features: drawingFeatures([circle(60 + k * 9, 80, 30 + k * 5, k)]) ?? [] },
      { classId: 'c2', features: drawingFeatures([zigzag(10 + k * 5, 40, 80 + k * 10, k)]) ?? [] }
    ]);
    const model = train('drawing', classes, samples);
    expect(guess(model, drawingFeatures([circle(150, 150, 60, 9)]) ?? []).classId).toBe('c1');
    expect(guess(model, drawingFeatures([zigzag(30, 30, 120, 9)]) ?? []).classId).toBe('c2');
  });
});
