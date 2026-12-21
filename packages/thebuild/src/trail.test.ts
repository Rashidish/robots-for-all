import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { thin, winningTrail } from './trail';

const world = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../content/worlds/dark-tunnel.json'), 'utf8')
) as unknown;

describe('the winning run on the world (TB-i2c)', () => {
  it('replays the recorded calls into a path inside the world, at most 400 points', () => {
    // Both motors forward from the start, stop after 3 s (packed [step, call, value]).
    const calls = [
      [0, 0, 100],
      [0, 1, 100],
      [150, 2, 0]
    ];
    const r = winningTrail(world, calls, 3200);
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.trail.length).toBeGreaterThan(10);
    expect(r.trail.length).toBeLessThanOrEqual(400);
    for (const p of r.trail) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(r.size.w);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(r.size.h);
    }
    const first = r.trail[0];
    const last = r.trail[r.trail.length - 1];
    expect(first && last && Math.hypot(last.x - first.x, last.y - first.y)).toBeGreaterThan(100);
    expect(winningTrail(world, calls, 3200, 50)?.trail).toHaveLength(50);
  });

  it('gives nothing for unreadable calls or a robot that never moved', () => {
    expect(winningTrail(world, null, 1000)).toBeNull();
    expect(winningTrail(world, [[0, 9, 1]], 1000)).toBeNull();
    expect(winningTrail(world, [[0, 2, 0]], 1000)).toBeNull();
  });

  it('thins evenly, keeping both ends', () => {
    const pts = Array.from({ length: 1001 }, (_, i) => i);
    const t = thin(pts, 5);
    expect(t).toEqual([0, 250, 500, 750, 1000]);
    expect(thin([1, 2], 5)).toEqual([1, 2]);
  });
});
