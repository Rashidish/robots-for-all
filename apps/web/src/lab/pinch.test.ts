import { describe, expect, it } from 'vitest';
import { clampZoom, distance, midpoint, pinchScroll, pinchZoom, ZOOM_MAX, ZOOM_MIN } from './pinch';

describe('two-finger zoom and pan (EL-22)', () => {
  it('zooms by how far the fingers spread, within the limits', () => {
    expect(pinchZoom(1, 100, 200)).toBe(2);
    expect(pinchZoom(2, 100, 50)).toBe(1);
    expect(pinchZoom(2, 100, 1000)).toBe(ZOOM_MAX);
    expect(pinchZoom(1, 100, 10)).toBe(ZOOM_MIN);
    expect(pinchZoom(1.5, 0, 50)).toBe(1.5);
    expect(clampZoom(Number.NaN)).toBe(ZOOM_MIN);
  });

  it('measures the fingers', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(midpoint({ x: 0, y: 10 }, { x: 20, y: 30 })).toEqual({ x: 10, y: 20 });
  });

  it('keeps the spot under the fingers there, and pans when they move together', () => {
    // At zoom 1 the fingers are 100 px in, on content at 100; at zoom 2 that content is at 200.
    expect(pinchScroll(0, 100, 100, 1, 2)).toBe(100);
    // No zoom change: moving the fingers 30 px left scrolls 30 px right.
    expect(pinchScroll(50, 100, 70, 2, 2)).toBe(80);
    // Never scrolls before the start.
    expect(pinchScroll(0, 10, 200, 1, 1)).toBe(0);
  });
});
