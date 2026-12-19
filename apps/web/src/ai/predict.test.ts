import { describe, expect, it } from 'vitest';
import { at, fit, nextX, shown, type Fit } from './predict';

function must(f: Fit | null): Fit {
  if (!f) throw new Error('no fit');
  return f;
}

describe('prediction', () => {
  it('fits a straight line exactly through numbers on a line', () => {
    const f = fit(
      [
        { x: 1, y: 3 },
        { x: 2, y: 5 },
        { x: 3, y: 7 },
        { x: 4, y: 9 }
      ],
      'line'
    );
    expect(f?.a).toBeCloseTo(1);
    expect(f?.b).toBeCloseTo(2);
    expect(f?.miss).toBeCloseTo(0);
    expect(at(must(f), 10)).toBeCloseTo(21);
  });

  it('fits a curve and says how wrong it can be', () => {
    const pts = [0, 1, 2, 3, 4, 5].map((x) => ({ x, y: x * x + (x % 2 ? 0.5 : -0.5) }));
    const curve = fit(pts, 'curve');
    const line = fit(pts, 'line');
    expect(curve?.c).toBeCloseTo(1, 1);
    expect(must(curve).miss).toBeLessThan(must(line).miss);
    expect(must(curve).worst).toBeGreaterThanOrEqual(must(curve).miss);
  });

  it('keeps precision with big x (years)', () => {
    const f = fit(
      [2020, 2021, 2022, 2023].map((x) => ({ x, y: 3 * (x - 2020) + 10 })),
      'curve'
    );
    expect(at(must(f), 2024)).toBeCloseTo(22, 4);
  });

  it('needs enough pairs and more than one x', () => {
    expect(
      fit(
        [
          { x: 1, y: 1 },
          { x: 2, y: 2 }
        ],
        'line'
      )
    ).toBeNull();
    expect(
      fit(
        [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
          { x: 3, y: 3 }
        ],
        'curve'
      )
    ).toBeNull();
    expect(
      fit(
        [
          { x: 1, y: 1 },
          { x: 1, y: 2 },
          { x: 1, y: 3 }
        ],
        'line'
      )
    ).toBeNull();
  });

  it('finds the next x and rounds for showing', () => {
    expect(
      nextX([
        { x: 1, y: 0 },
        { x: 3, y: 0 },
        { x: 5, y: 0 }
      ])
    ).toBe(7);
    expect(nextX([{ x: 1, y: 0 }])).toBeNull();
    expect(shown(2.345)).toBe('2.3');
    expect(shown(4)).toBe('4');
  });
});
