// The drawing trainer's numbers (docs/specs/ai-lab.md AI-8): a shape drawn on screen becomes
// POINTS points spaced evenly along the pen's path, moved to the middle and scaled to the same
// size, so a big circle and a small one in a corner give the same numbers. Two numbers per point
// (across and down). No camera, no microphone: only where the finger went.

export interface Point {
  x: number;
  y: number;
}

/** A shape is one or more strokes (finger down, move, up). */
export type Strokes = readonly (readonly Point[])[];

export const POINTS = 16;
/** The numbers each drawing gives: across and down for every point. */
export const DRAWING_FEATURES = POINTS * 2;
/** Fewer points than this is a tap, not a drawing. */
export const MIN_POINTS = 3;

const gap = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** POINTS points spaced evenly along the path (strokes joined in the order drawn). */
export function resample(strokes: Strokes, n = POINTS): Point[] {
  const path = strokes.flat();
  if (path.length === 0) return [];
  let length = 0;
  for (let i = 1; i < path.length; i++) length += gap(path[i - 1] as Point, path[i] as Point);
  const first = path[0] as Point;
  if (length === 0) return Array.from({ length: n }, () => ({ ...first }));
  const step = length / (n - 1);
  const out: Point[] = [{ ...first }];
  let walked = 0;
  let next = step;
  for (let i = 1; i < path.length && out.length < n; i++) {
    const a = path[i - 1] as Point;
    const b = path[i] as Point;
    const d = gap(a, b);
    while (d > 0 && walked + d >= next && out.length < n) {
      const t = (next - walked) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      next += step;
    }
    walked += d;
  }
  const last = path[path.length - 1] as Point;
  while (out.length < n) out.push({ ...last });
  return out;
}

/**
 * A drawing's numbers, or null when it is too small to be a drawing. Moved so its middle is at
 * 0, 0 and scaled so its bigger side is 1 (a line keeps its shape: it isn't stretched into a box).
 */
export function drawingFeatures(strokes: Strokes): number[] | null {
  const count = strokes.reduce((a, s) => a + s.length, 0);
  if (count < MIN_POINTS) return null;
  const pts = resample(strokes);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys)
  ];
  const size = Math.max(maxX - minX, maxY - minY);
  if (size < 1e-6) return null;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return pts.flatMap((p) => [(p.x - cx) / size, (p.y - cy) / size]);
}
