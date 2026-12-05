// The face check's arithmetic (submissions spec §3.2, SUB-1c1), kept apart from TensorFlow.js so
// it can be tested: BlazeFace's anchors, decoding its raw outputs into boxes, removing overlaps,
// the tiles a photo is scanned in, and how far a blur reaches beyond a face.
//
// The model is MediaPipe's BlazeFace "back" (the back-camera model for faces further away,
// 256 × 256, Apache-2.0): 896 anchors, 512 on a 16 × 16 grid (2 per cell) and 384 on an 8 × 8
// grid (6 per cell). Each anchor has a score and 16 numbers: the box's centre offset, width and
// height in input pixels, then 6 landmarks (unused here).

export const INPUT = 256;
/** Anything at or above this is treated as a face. Lower than the usual 0.75: unsure means blur. */
export const MIN_SCORE = 0.5;

export interface Box {
  /** Fractions of the region scanned (0–1), or pixels once placed on the photo. */
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

/** Anchor centres (fractions of the input), in the model's output order. */
export function anchors(): [number, number][] {
  const out: [number, number][] = [];
  for (const [grid, perCell] of [
    [16, 2],
    [8, 6]
  ] as const) {
    for (let y = 0; y < grid; y++)
      for (let x = 0; x < grid; x++)
        for (let a = 0; a < perCell; a++) out.push([(x + 0.5) / grid, (y + 0.5) / grid]);
  }
  return out;
}
const ANCHORS = anchors();

const sigmoid = (v: number) => 1 / (1 + Math.exp(-Math.max(-100, Math.min(100, v))));

/**
 * Boxes at or above MIN_SCORE from the raw outputs: `scores` (896 logits) and `boxes` (896 × 16),
 * both with the 512 stride-8 anchors first. Coordinates are fractions of the input square.
 */
export function decode(scores: ArrayLike<number>, boxes: ArrayLike<number>): Box[] {
  const out: Box[] = [];
  for (let i = 0; i < ANCHORS.length; i++) {
    const score = sigmoid(scores[i] ?? -100);
    if (score < MIN_SCORE) continue;
    const [ax, ay] = ANCHORS[i] ?? [0, 0];
    const cx = (boxes[i * 16] ?? 0) / INPUT + ax;
    const cy = (boxes[i * 16 + 1] ?? 0) / INPUT + ay;
    const w = (boxes[i * 16 + 2] ?? 0) / INPUT;
    const h = (boxes[i * 16 + 3] ?? 0) / INPUT;
    if (w <= 0 || h <= 0) continue;
    out.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
  }
  return out;
}

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const both = w * h;
  return both / (a.w * a.h + b.w * b.h - both);
};

/** Keeps the best of boxes that overlap by more than `limit` (intersection over union). */
export function dropOverlaps(boxes: readonly Box[], limit = 0.3): Box[] {
  const kept: Box[] = [];
  for (const b of [...boxes].sort((p, q) => q.score - p.score))
    if (kept.every((k) => overlap(k, b) <= limit)) kept.push(b);
  return kept;
}

export interface Region {
  x: number;
  y: number;
  size: number;
}

/** The smallest square scanned: no smaller than the model's own view. */
export const MIN_TILE = INPUT;

/**
 * Where to scan a w × h photo: one square around the whole photo (padded), then overlapping
 * squares half the long side across, so smaller faces (people further back, a crowd behind the
 * robot) fill more of the model's view.
 */
export function regions(w: number, h: number): Region[] {
  const long = Math.max(w, h);
  const out: Region[] = [{ x: (w - long) / 2, y: (h - long) / 2, size: long }];
  for (const part of [2]) {
    const size = Math.round(long / part);
    if (size < MIN_TILE) break;
    // Squares overlap by half, so a face on an edge is whole in the next one.
    const steps = (span: number) => {
      const last = Math.max(0, span - size);
      if (last === 0) return [0];
      const n = Math.ceil(last / (size / 2));
      return Array.from({ length: n + 1 }, (_, i) => Math.round((last * i) / n));
    };
    for (const y of steps(h)) for (const x of steps(w)) out.push({ x, y, size });
  }
  return out;
}

/** A box found in a region, placed on the photo in pixels. */
export const place = (b: Box, r: Region): Box => ({
  x: r.x + b.x * r.size,
  y: r.y + b.y * r.size,
  w: b.w * r.size,
  h: b.h * r.size,
  score: b.score
});

/**
 * The area to blur for a face: wider than the box the model gives (it covers eyes to mouth), so
 * hair, ears and chin are covered too; kept inside the photo.
 */
export function blurArea(
  b: Box,
  w: number,
  h: number
): { x: number; y: number; w: number; h: number } {
  const grow = 0.5;
  const x = Math.max(0, Math.floor(b.x - b.w * grow));
  const y = Math.max(0, Math.floor(b.y - b.h * grow * 1.2));
  const right = Math.min(w, Math.ceil(b.x + b.w * (1 + grow)));
  const bottom = Math.min(h, Math.ceil(b.y + b.h * (1 + grow)));
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
}

/** Photo size after shrinking: the long edge at most `long` pixels (spec §3.2: 1280). */
export function fit(w: number, h: number, long = 1280): { w: number; h: number } {
  const s = Math.min(1, long / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}
