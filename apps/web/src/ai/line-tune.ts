// The self-tuning line follower (docs/specs/ai-lab.md AI-18): a two-sensor line follower in the
// simulator whose one number, how hard it turns, is tuned by the robot itself. It tries a little
// more and a little less, keeps whichever ran better, and takes smaller steps when neither helps
// (hill climbing). Every try is a full simulator run, so learners see the numbers change and the
// path get smoother. Pure TypeScript; nothing leaves the phone.
import { Sim, type Driver } from '../../../../packages/sim/src/sim';
import type { World } from '../../../../packages/sim/src/world';
import { distToSegment, type Point } from '../../../../packages/sim/src/util';

/** A run ends when the robot is this far from the line: it has lost it. */
export const LOST_MM = 80;
/** Path points kept for drawing: one every this many steps. */
const PATH_EVERY = 5;

export interface Settings {
  /** Forward speed, 0–100. */
  speed: number;
  /** How much one wheel slows (and the other speeds up) when a sensor sees the line, 0–100. */
  turn: number;
}

export interface Run {
  turn: number;
  finished: boolean;
  lost: boolean;
  timeMs: number;
  /** How far along the line it got, 0–1. */
  progress: number;
  path: Point[];
}

/** Steer towards the side whose sensor sees the line; straight on otherwise. */
export function follower({ speed, turn }: Settings): Driver {
  const clamp = (v: number) => Math.max(-100, Math.min(100, v));
  return (robot) => {
    const left = robot.line('left');
    const right = robot.line('right');
    const k = left === right ? 0 : left ? -turn : turn;
    robot.setMotor('left', clamp(speed + k));
    robot.setMotor('right', clamp(speed - k));
  };
}

function lineOf(world: World): Point[] {
  return world.lines[0]?.points ?? [];
}

/** How far along the world's first line the point nearest `p` is, 0–1, and how far away it is. */
export function along(world: World, p: Point): { progress: number; away: number } {
  const pts = lineOf(world);
  let total = 0;
  let best = { away: Infinity, at: 0 };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const away = distToSegment(p, a, b);
    if (away < best.away) {
      const t = len
        ? Math.max(
            0,
            Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len ** 2)
          )
        : 0;
      best = { away, at: total + t * len };
    }
    total += len;
  }
  return { progress: total ? best.at / total : 0, away: best.away };
}

/** One full run with these settings. */
export function runOnce(world: World, settings: Settings): Run {
  const sim = new Sim(world);
  const driver = follower(settings);
  const maxMs = world.timeLimitMs ?? 60_000;
  const path: Point[] = [];
  let lost = false;
  let progress = 0;
  let steps = 0;
  while (!sim.finished && sim.timeMs < maxMs) {
    sim.step(driver);
    const p = sim.pose;
    if (steps++ % PATH_EVERY === 0) path.push({ x: p.x, y: p.y });
    const where = along(world, p);
    progress = Math.max(progress, where.progress);
    if (where.away > LOST_MM) {
      lost = true;
      break;
    }
  }
  const finished = sim.status === 'done';
  return {
    turn: settings.turn,
    finished,
    lost,
    timeMs: sim.timeMs,
    progress: finished ? 1 : progress,
    path
  };
}

/** Lower is better: finishing beats not finishing, then faster beats slower. */
export function cost(run: Run): number {
  return run.finished ? run.timeMs : 1_000_000 * (1 - run.progress) + 100_000;
}

/** The robot tuning its own turning (hill climbing on one number). */
export class Tuner {
  best: Run;
  stepSize: number;
  readonly tries: Run[] = [];

  constructor(
    readonly world: World,
    readonly speed: number,
    start = 5,
    stepSize = 20
  ) {
    this.best = this.attempt(start);
    this.stepSize = stepSize;
  }

  private attempt(turn: number): Run {
    const run = runOnce(this.world, { speed: this.speed, turn });
    this.tries.push(run);
    return run;
  }

  /** Done when the steps are too small to matter. */
  get done(): boolean {
    return this.stepSize < 2;
  }

  /** One round: try a bit more and a bit less turning, keep the better, or take smaller steps. */
  round(): void {
    if (this.done) return;
    const t = this.best.turn;
    const candidates = [t + this.stepSize, t - this.stepSize]
      .filter((v) => v >= 0 && v <= 100)
      .map((v) => this.attempt(v));
    const better = candidates.filter((r) => cost(r) < cost(this.best));
    better.sort((a, b) => cost(a) - cost(b));
    const top = better[0];
    if (top) this.best = top;
    else this.stepSize = Math.floor(this.stepSize / 2);
  }
}
