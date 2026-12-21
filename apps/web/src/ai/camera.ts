// The camera trainer's numbers (docs/specs/ai-lab.md AI-13): each camera picture is turned into
// numbers on the phone and never kept. The picture is cut to a square in the middle and shrunk to
// SIZE by SIZE pixels in memory; its numbers say what colours it has, where it is light and dark,
// and which way its edges run. That is enough to tell objects apart in the same light (a can from
// a bottle, two kinds of leaf, kit parts), not people: faces are refused before this runs (the
// face check from submissions, SUB-1c1). No image model is downloaded: the numbers are worked out
// here, so the trainer costs no data. Pure, so it can be tested.

/** The square the picture is shrunk to. */
export const SIZE = 48;
/** Colour bins around the colour wheel. */
export const HUES = 12;
/** The light and dark map: GRID by GRID squares. */
export const GRID = 6;
/** Edge directions, from flat to upright and back. */
export const EDGES = 8;
/** 12 colours + 4 colour figures + 36 light and dark + 8 edge directions + 1 edge amount. */
export const FEATURES = HUES + 4 + GRID * GRID + EDGES + 1;

/**
 * A face this big or bigger (as a share of the picture's short side) leaves the picture out. The
 * face check is told to find faces generously; much smaller marks are distant or not faces at all,
 * and nothing that small survives the 48 by 48 square the numbers are made from.
 */
export const FACE_SHARE = 0.05;

/** Whether the face check's finds leave this picture out. */
export function hasFace(found: readonly { w: number; h: number }[], w: number, h: number): boolean {
  const least = Math.min(w, h) * FACE_SHARE;
  return found.some((f) => Math.max(f.w, f.h) >= least);
}

/** The middle square of a w by h picture, as the source rectangle to draw from. */
export function middleSquare(w: number, h: number): { x: number; y: number; side: number } {
  const side = Math.min(w, h);
  return { x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), side };
}

/** Hue (0..1), saturation and value (0..1) of one pixel. */
function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [h / 6, max === 0 ? 0 : d / max, max];
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * A picture's numbers, from its SIZE by SIZE pixels as RGBA (as a canvas gives them): FEATURES
 * numbers, each roughly between -1 and 1.
 */
export function pictureFeatures(rgba: ArrayLike<number>, size = SIZE): number[] {
  const n = size * size;
  const grey = new Float64Array(n);
  const hues = new Array<number>(HUES).fill(0);
  let colourWeight = 0;
  let sumV = 0;
  let sumV2 = 0;
  let sumS = 0;
  let colourful = 0;
  for (let i = 0; i < n; i++) {
    const r = (rgba[i * 4] ?? 0) / 255;
    const g = (rgba[i * 4 + 1] ?? 0) / 255;
    const b = (rgba[i * 4 + 2] ?? 0) / 255;
    const [h, s, v] = hsv(r, g, b);
    grey[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const w = s * v;
    const bin = Math.min(HUES - 1, Math.floor(h * HUES));
    hues[bin] = (hues[bin] ?? 0) + w;
    colourWeight += w;
    sumV += v;
    sumV2 += v * v;
    sumS += s;
    if (s > 0.25 && v > 0.2) colourful++;
  }
  const colours = hues.map((x) => (colourWeight > 1e-6 ? x / colourWeight : 0));
  const meanV = sumV / n;
  const figures = [
    meanV,
    Math.sqrt(Math.max(0, sumV2 / n - meanV * meanV)) * 2,
    sumS / n,
    colourful / n
  ];

  // Light and dark: the mean grey of each grid square, compared with the whole picture.
  const cell = size / GRID;
  const squares: number[] = [];
  for (let gy = 0; gy < GRID; gy++)
    for (let gx = 0; gx < GRID; gx++) {
      let sum = 0;
      let count = 0;
      for (let y = Math.floor(gy * cell); y < Math.floor((gy + 1) * cell); y++)
        for (let x = Math.floor(gx * cell); x < Math.floor((gx + 1) * cell); x++) {
          sum += grey[y * size + x] ?? 0;
          count++;
        }
      squares.push(count ? sum / count : 0);
    }
  const mean = squares.reduce((a, b) => a + b, 0) / squares.length;
  const sd = Math.sqrt(squares.reduce((a, b) => a + (b - mean) ** 2, 0) / squares.length);
  const light = squares.map((x) => clamp((x - mean) / Math.max(sd, 0.02) / 3, -1, 1));

  // Edges: which way they run (Sobel), weighted by how strong they are.
  const dirs = new Array<number>(EDGES).fill(0);
  let strength = 0;
  for (let y = 1; y < size - 1; y++)
    for (let x = 1; x < size - 1; x++) {
      const p = (dx: number, dy: number) => grey[(y + dy) * size + x + dx] ?? 0;
      const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
      const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
      const m = Math.hypot(gx, gy);
      if (m < 0.05) continue;
      // The direction the edge runs, folded into 0..π (an edge has no front or back).
      const a = (Math.atan2(gy, gx) + Math.PI * 1.5) % Math.PI;
      const bin = Math.min(EDGES - 1, Math.floor((a / Math.PI) * EDGES));
      dirs[bin] = (dirs[bin] ?? 0) + m;
      strength += m;
    }
  const edges = dirs.map((x) => (strength > 1e-6 ? x / strength : 0));
  const amount = clamp(strength / ((size - 2) * (size - 2)) / 2, 0, 1);

  return [...colours, ...figures, ...light, ...edges, amount];
}
