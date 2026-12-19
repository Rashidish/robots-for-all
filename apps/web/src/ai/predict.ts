// The prediction trainer's maths (docs/specs/ai-lab.md AI-11): fit a straight line or a simple
// curve (a parabola) through the learner's numbers by least squares, predict the next value and
// say how wrong it can be (the typical miss on the learner's own numbers). Pure TypeScript; the
// numbers stay on the phone.

export interface Pair {
  x: number;
  y: number;
}

export type Shape = 'line' | 'curve';

/** A fitted rule y = a + b·x (+ c·x² for a curve). */
export interface Fit {
  shape: Shape;
  a: number;
  b: number;
  c: number;
  /** The typical miss on the learner's own numbers (root mean square). */
  miss: number;
  /** The biggest miss on the learner's own numbers. */
  worst: number;
}

/** At least this many pairs before a line, one more for a curve. */
export const MIN_PAIRS = 3;
export const MAX_PAIRS = 50;

export const need = (shape: Shape): number => (shape === 'line' ? MIN_PAIRS : MIN_PAIRS + 1);

export const at = (fit: Fit, x: number): number => fit.a + fit.b * x + fit.c * x * x;

/** Solve a small square system by Gaussian elimination; null when it has no single answer. */
function solve(m: number[][], v: number[]): number[] | null {
  const n = v.length;
  const A = m.map((row, i) => [...row, v[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(A[r]?.[col] ?? 0) > Math.abs(A[pivot]?.[col] ?? 0)) pivot = r;
    const p = A[pivot];
    if (!p || Math.abs(p[col] ?? 0) < 1e-9) return null;
    [A[col], A[pivot]] = [p, A[col] ?? p];
    const row = A[col] ?? p;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const other = A[r];
      if (!other) continue;
      const f = (other[col] ?? 0) / (row[col] ?? 1);
      for (let k = col; k <= n; k++) other[k] = (other[k] ?? 0) - f * (row[k] ?? 0);
    }
  }
  return A.map((row, i) => (row[n] ?? 0) / (row[i] ?? 1));
}

/** The best line or curve through the pairs, or null with too few pairs or all x the same. */
export function fit(pairs: readonly Pair[], shape: Shape): Fit | null {
  const ok = pairs.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (ok.length < need(shape)) return null;
  const k = shape === 'line' ? 2 : 3;
  // Centre x so big numbers (years, rands) don't lose precision, then shift back.
  const mx = ok.reduce((s, p) => s + p.x, 0) / ok.length;
  const sums = Array.from({ length: 2 * k - 1 }, (_, i) =>
    ok.reduce((s, p) => s + (p.x - mx) ** i, 0)
  );
  const m = Array.from({ length: k }, (_, r) =>
    Array.from({ length: k }, (_, c) => sums[r + c] ?? 0)
  );
  const v = Array.from({ length: k }, (_, r) => ok.reduce((s, p) => s + p.y * (p.x - mx) ** r, 0));
  const w = solve(m, v);
  if (!w) return null;
  const [w0 = 0, w1 = 0, w2 = 0] = w;
  // y = w0 + w1(x−mx) + w2(x−mx)²  →  a + b·x + c·x²
  const out = { shape, a: w0 - w1 * mx + w2 * mx * mx, b: w1 - 2 * w2 * mx, c: w2 };
  const misses = ok.map((p) => Math.abs(p.y - at({ ...out, miss: 0, worst: 0 }, p.x)));
  return {
    ...out,
    miss: Math.sqrt(misses.reduce((s, d) => s + d * d, 0) / misses.length),
    worst: Math.max(...misses)
  };
}

/** The next x after the learner's numbers: one step on from the last, using the usual gap. */
export function nextX(pairs: readonly Pair[]): number | null {
  const xs = pairs
    .map((p) => p.x)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const last = xs[xs.length - 1];
  if (last === undefined || xs.length < 2) return null;
  const first = xs[0] ?? last;
  return last + (last - first) / (xs.length - 1);
}

/** A number rounded for showing: at most `places` decimals, no trailing zeros. */
export const shown = (n: number, places = 1): string =>
  String(Math.round(n * 10 ** places) / 10 ** places);
