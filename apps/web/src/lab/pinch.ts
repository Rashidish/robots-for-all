// Two-finger zoom and pan on the breadboard (electronics lab EL-22). The board is drawn at
// `zoom` times the width of its scrolling box; these keep the spot between the two fingers
// under the fingers while they spread, pinch or move together.

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;

export interface Point {
  x: number;
  y: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return ZOOM_MIN;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The zoom after the fingers moved from `startDist` apart to `dist` apart. */
export function pinchZoom(startZoom: number, startDist: number, dist: number): number {
  if (startDist <= 0) return clampZoom(startZoom);
  return clampZoom((startZoom * dist) / startDist);
}

/**
 * The new scroll offset along one side: what was under the fingers' midpoint `before` (at
 * `oldZoom`) is under it `after` (at `newZoom`). Both midpoints are measured from the box's edge.
 */
export function pinchScroll(
  scroll: number,
  before: number,
  after: number,
  oldZoom: number,
  newZoom: number
): number {
  return Math.max(0, ((scroll + before) * newZoom) / oldZoom - after);
}
