// Robots that learn, on a grid (docs/specs/ai-lab.md AI-16, AI-17): a small square world with
// walls, a start and a goal. Path finding searches it step by step (breadth first, so the first
// route found is a shortest one); the maze learner learns by reward (Q-learning): it tries moves,
// gets points for reaching the goal, loses them for bumps and for each step, and gets better each
// round. Pure TypeScript, seeded so every phone gets the same rounds.
import { mulberry32 } from '../../../../packages/sim/src/util';

export interface Grid {
  size: number;
  /** walls[row * size + col]: a block the robot can't enter. */
  walls: boolean[];
  start: number;
  goal: number;
}

export const GRID_SIZE = 7;
/** North, east, south, west. */
export const MOVES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
] as const;

export function emptyGrid(size = GRID_SIZE): Grid {
  return {
    size,
    walls: Array.from({ length: size * size }, () => false),
    start: 0,
    goal: size * size - 1
  };
}

/** A starting world with a few walls, so there is more than one way round. */
export function exampleGrid(): Grid {
  const g = emptyGrid();
  for (const i of [8, 9, 10, 12, 22, 23, 24, 25, 33, 36, 38, 39, 40, 43]) g.walls[i] = true;
  return g;
}

/** Where a move from cell `at` leads, or null at the edge or into a wall. */
export function step(g: Grid, at: number, move: number): number | null {
  const [dx, dy] = MOVES[move] ?? [0, 0];
  const col = (at % g.size) + dx;
  const row = Math.floor(at / g.size) + dy;
  if (col < 0 || row < 0 || col >= g.size || row >= g.size) return null;
  const to = row * g.size + col;
  return g.walls[to] ? null : to;
}

export interface SearchFrame {
  /** Cells waiting to be looked at, in order. */
  frontier: number[];
  /** Cells already looked at. */
  visited: number[];
  /** The shortest route, start to goal, once found (empty if there is none). */
  path: number[] | null;
}

/** Breadth-first search, one frame per cell looked at, then a last frame with the route. */
export function searchFrames(g: Grid): SearchFrame[] {
  const from = new Map<number, number>([[g.start, -1]]);
  const queue = [g.start];
  const visited: number[] = [];
  const frames: SearchFrame[] = [{ frontier: [...queue], visited: [], path: null }];
  while (queue.length) {
    const here = queue.shift() ?? g.start;
    visited.push(here);
    if (here === g.goal) break;
    for (let m = 0; m < 4; m++) {
      const to = step(g, here, m);
      if (to === null || from.has(to)) continue;
      from.set(to, here);
      queue.push(to);
    }
    frames.push({ frontier: [...queue], visited: [...visited], path: null });
  }
  const path: number[] = [];
  if (from.has(g.goal)) {
    for (let c = g.goal; c !== -1; c = from.get(c) ?? -1) path.unshift(c);
  }
  frames.push({ frontier: [], visited: [...visited], path });
  return frames;
}

export interface Rewards {
  /** Points for reaching the goal. */
  goal: number;
  /** Points lost for bumping into a wall or the edge. */
  bump: number;
  /** Points lost for every step (so shorter is better). */
  step: number;
}

export const DEFAULT_REWARDS: Rewards = { goal: 100, bump: 10, step: 1 };
/** A round ends after this many moves even without reaching the goal. */
export const MAX_MOVES = 100;

export interface Round {
  score: number;
  moves: number;
  reached: boolean;
}

/** The maze learner: a table of how good each move is from each cell (Q-learning). */
export class Learner {
  readonly q: number[][];
  private readonly rand: () => number;
  rounds: Round[] = [];

  constructor(
    readonly grid: Grid,
    public rewards: Rewards = DEFAULT_REWARDS,
    seed = 1,
    readonly rate = 0.5,
    readonly future = 0.9
  ) {
    this.q = Array.from({ length: grid.size * grid.size }, () => [0, 0, 0, 0]);
    this.rand = mulberry32(seed);
  }

  /** How often it tries something new: a lot at first, less as it learns. */
  explore(): number {
    return Math.max(0.05, 0.5 * 0.9 ** this.rounds.length);
  }

  private best(at: number): number {
    const row = this.q[at] ?? [0, 0, 0, 0];
    const top = Math.max(...row);
    const ties = [0, 1, 2, 3].filter((m) => row[m] === top);
    return ties[Math.floor(this.rand() * ties.length)] ?? 0;
  }

  /** One round from the start: tries, scores and learns. */
  round(): Round {
    const g = this.grid;
    let at = g.start;
    let score = 0;
    let moves = 0;
    const explore = this.explore();
    while (at !== g.goal && moves < MAX_MOVES) {
      const move = this.rand() < explore ? Math.floor(this.rand() * 4) : this.best(at);
      const to = step(g, at, move);
      const next = to ?? at;
      const reward =
        -this.rewards.step +
        (to === null ? -this.rewards.bump : 0) +
        (next === g.goal ? this.rewards.goal : 0);
      const row = this.q[at] ?? [0, 0, 0, 0];
      const ahead = next === g.goal ? 0 : Math.max(...(this.q[next] ?? [0]));
      row[move] = (row[move] ?? 0) + this.rate * (reward + this.future * ahead - (row[move] ?? 0));
      score += reward;
      at = next;
      moves += 1;
    }
    const r = { score: Math.round(score), moves, reached: at === g.goal };
    this.rounds.push(r);
    return r;
  }

  /** The route it would take now, always picking its best move (stops at a loop or the edge). */
  route(): number[] {
    const g = this.grid;
    const out = [g.start];
    const seen = new Set(out);
    let at = g.start;
    while (at !== g.goal && out.length <= g.size * g.size) {
      const row = this.q[at] ?? [0, 0, 0, 0];
      const move = row.indexOf(Math.max(...row));
      const to = step(g, at, move);
      if (to === null || seen.has(to)) break;
      out.push(to);
      seen.add(to);
      at = to;
    }
    return out;
  }
}
