import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../../../packages/sim/src/index';
import spec from '../../../../content/worlds/follow-the-line.json';
import twistySpec from '../../../../content/worlds/twisty-line.json';
import { along, cost, follower, runOnce, Tuner } from './line-tune';

const world = buildWorld(spec);

describe('the self-tuning line follower', () => {
  it('measures how far along the line a point is', () => {
    expect(along(world, { x: 100, y: 600 }).progress).toBe(0);
    expect(along(world, { x: 2300, y: 600 }).progress).toBeCloseTo(1);
    // The top of the first hump is at (1000, 350), with the line bending away on both sides.
    expect(along(world, { x: 1000, y: 400 }).away).toBeGreaterThan(45);
    expect(along(world, { x: 1000, y: 400 }).away).toBeLessThanOrEqual(50);
  });

  it('steers towards the sensor that sees the line', () => {
    const set: Record<string, number> = {};
    const robot = {
      line: (side: string) => side === 'left',
      setMotor: (side: string, v: number) => (set[side] = v)
    };
    follower({ speed: 60, turn: 30 })(robot as never, 0);
    expect(set).toEqual({ left: 30, right: 90 });
  });

  it('loses the line when it hardly turns, and finishes when it turns enough', () => {
    const weak = runOnce(world, { speed: 60, turn: 5 });
    expect(weak.lost).toBe(true);
    expect(weak.progress).toBeLessThan(0.5);
    const strong = runOnce(world, { speed: 60, turn: 40 });
    expect(strong.finished).toBe(true);
    expect(cost(strong)).toBeLessThan(cost(weak));
  });

  it('tunes itself from a turn that fails to one that finishes, then stops', () => {
    const tuner = new Tuner(world, 80, 5);
    expect(tuner.best.finished).toBe(false);
    for (let i = 0; i < 20 && !tuner.done; i++) tuner.round();
    expect(tuner.done).toBe(true);
    expect(tuner.best.finished).toBe(true);
    expect(tuner.tries.length).toBeGreaterThan(3);
    // Every try it kept was at least as good as the start.
    expect(cost(tuner.best)).toBeLessThanOrEqual(Math.min(...tuner.tries.map(cost)));
  });

  it('on the twisty line (AI-e2b) a turn that is enough for Follow the line is not, and tuning finds one', () => {
    const twisty = buildWorld(twistySpec);
    expect(runOnce(world, { speed: 60, turn: 30 }).finished).toBe(true);
    expect(runOnce(twisty, { speed: 60, turn: 30 }).lost).toBe(true);
    const tuner = new Tuner(twisty, 60, 10);
    for (let i = 0; i < 20 && !tuner.done; i++) tuner.round();
    expect(tuner.best.finished).toBe(true);
    expect(tuner.best.turn).toBeGreaterThan(30);
  });
});
