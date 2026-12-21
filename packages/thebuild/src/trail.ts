// The winning run on the special edition's world (docs/specs/the-build.md TB-21, TB-i2c): the
// winning entry's recorded robot calls (already checked by its rerun, packages/rerun) replayed on
// the world in 20 ms steps, as packages/sim's replay() does, keeping where the robot was. The
// path is thinned to at most 400 points for page 3. Pure: runs in the back office's Worker.
import { applyCall, buildWorld, type CallRecord, Sim } from '../../sim/src/index';
import { SPECIAL_COUNTS } from './special';

// As packages/rerun CALL_CODES: calls are packed [step, call, value] with the call by its place.
const CODES = ['motor_left', 'motor_right', 'stop', 'pen'] as const;

function unpack(raw: unknown): CallRecord[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CallRecord[] = [];
  for (const c of raw as unknown[]) {
    if (!Array.isArray(c) || c.length !== 3) return null;
    const [step, code, value] = c as unknown[];
    const call = CODES[code as number];
    if (typeof step !== 'number' || typeof value !== 'number' || !call) return null;
    out.push({ step, call, value });
  }
  return out;
}

/** Keeps the first and last points and evenly spaced ones between, `max` in all. */
export function thin<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max) return [...points];
  if (max < 2) return points.slice(0, max);
  return Array.from(
    { length: max },
    (_, i) => points[Math.round((i * (points.length - 1)) / (max - 1))] as T
  );
}

export interface WinningTrail {
  size: { w: number; h: number };
  trail: { x: number; y: number }[];
}

/**
 * The robot's path for a recorded run on a world, or null when the calls can't be read or the
 * robot never moved. `timeMs` (the run's time) ends the replay; without it the world's limit does.
 */
export function winningTrail(
  worldSpec: unknown,
  packed: unknown,
  timeMs: number | null,
  max: number = SPECIAL_COUNTS.trail
): WinningTrail | null {
  const calls = unpack(packed);
  if (!calls || calls.length === 0) return null;
  const world = buildWorld(worldSpec);
  // A program that never drives the right motor is a one-motor cart (M4 spec §2).
  const sim = new Sim(world, { oneMotor: !calls.some((c) => c.call === 'motor_right') });
  const endMs = (timeMs ?? world.timeLimitMs ?? 600_000) + 20;
  const round = (n: number) => Math.round(n * 10) / 10;
  const path: { x: number; y: number }[] = [{ x: round(sim.pose.x), y: round(sim.pose.y) }];
  let next = 0;
  while (!sim.finished && sim.timeMs < endMs) {
    const step = sim.timeMs / 20;
    while (next < calls.length && (calls[next]?.step ?? Infinity) <= step) {
      const c = calls[next];
      if (c) applyCall(sim, c);
      next++;
    }
    sim.step();
    const p = { x: round(sim.pose.x), y: round(sim.pose.y) };
    const last = path[path.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) path.push(p);
  }
  if (path.length < 2) return null;
  const inside = path.map((p) => ({
    x: Math.min(Math.max(p.x, 0), world.width),
    y: Math.min(Math.max(p.y, 0), world.height)
  }));
  return { size: { w: world.width, h: world.height }, trail: thin(inside, max) };
}
