// Junior (Grades R–2, spec docs/specs/junior.md, ADR-0019): picture-block programs on a grid. A
// program is a row of cards read left to right after the start flag. A repeat number belongs to the
// move card after it (CAPS shows it under the arrow, FR-11): it is stored as "×N" just before the
// card and counts as part of that card. Missions are data (content/junior), and the build checks
// each one can be solved in its "fewest cards" (FR-4). Moves are written one of two ways (FR-10):
// - arrows (CAPS Grades R–1): up, right, down, left; the robot turns itself to face the arrow.
//   "arrows-slide" (Grade R Terms 1–2): one arrow moves until a rock or the edge stops it.
// - turns (CAPS Grade 2): forward, back, turn left, turn right, turn around.
// The same program becomes robot calls for the real cart (FR-5): one square is SQUARE_MM.

/** Direction arrows (CAPS Grades R–1): the robot faces the arrow, then moves. */
export const ARROWS = ['north', 'east', 'south', 'west'] as const;
export type Arrow = (typeof ARROWS)[number];
export const ACTIONS = [
  'forward',
  'back',
  'left',
  'right',
  'around',
  // Grade 2 (FR-13): jump two squares forward, over a log.
  'jump',
  ...ARROWS,
  // Grade 2 Term 4 (FR-13): rule cards, not steps. Whenever the robot lands on a yellow tile,
  // it turns left or right.
  'when_left',
  'when_right',
  'wait',
  'beep',
  'light',
  'stop'
] as const;
export type Action = (typeof ACTIONS)[number];
export const REPEATS = ['x2', 'x3', 'x4', 'x5'] as const;
export type Repeat = (typeof REPEATS)[number];
export type Block = Action | Repeat;
export const BLOCKS: readonly Block[] = [...ACTIONS, ...REPEATS];
/** At most 20 cards per program at launch (FR-2); a repeat number is part of its card. */
export const MAX_BLOCKS = 20;
/** Cards that move or turn the robot, and so can carry a repeat number. */
export const MOVES: readonly Action[] = [
  'forward',
  'back',
  'left',
  'right',
  'around',
  'jump',
  ...ARROWS
];
/** Rule cards (FR-13 IF tile): they set what happens on a yellow tile, and take no step. */
export const RULES: readonly Action[] = ['when_left', 'when_right'];
const isRule = (b: Block): boolean => RULES.includes(b as Action);

export const MODES = ['arrows', 'arrows-slide', 'turns'] as const;
export type Mode = (typeof MODES)[number];
/** The cards each way of moving may use (FR-10). */
const MODE_BLOCKS: Record<Mode, readonly Block[]> = {
  arrows: [...ARROWS, 'x2', 'x3', 'x4', 'x5', 'wait', 'beep', 'light', 'stop'],
  // Each Grade R card is one action: no repeats (CAPS Table 2.2, C.2).
  'arrows-slide': [...ARROWS, 'wait', 'beep', 'light', 'stop'],
  turns: [
    'forward',
    'back',
    'left',
    'right',
    'around',
    'jump',
    'when_left',
    'when_right',
    'x2',
    'x3',
    'x4',
    'x5',
    'wait',
    'beep',
    'light',
    'stop'
  ]
};
/**
 * Kinds of mission (FR-12): build from scratch; complete a program with gaps; fix a wrong
 * program; predict where a program ends; choose the program that works (or the shortest); shorten
 * a working program. Patterns come with step 6.
 */
export const KINDS = [
  'build',
  'complete',
  'fix',
  'predict',
  'choose',
  'shorten',
  'pattern'
] as const;
/**
 * Pattern tasks (FR-12 `pattern`, CAPS C.6–C.7, D.8–D.9): copy a row of picture cards, complete
 * it (gaps are null), tap the one card that breaks it, or make your own repeating pattern.
 */
export const PATTERN_TASKS = ['copy', 'complete', 'error', 'make'] as const;
export type PatternTask = (typeof PATTERN_TASKS)[number];
export type Kind = (typeof KINDS)[number];
/** CAPS Foundation Phase codes: C.1–C.7 coding, R.1–R.7 robotics, D.1–D.10 digital concepts. */
export const CAPS_CODE = /^(C\.[1-7]|R\.[1-7]|D\.([1-9]|10))$/;
/**
 * Codes CAPS doesn't teach in a grade (docs/caps-foundation-codes.md, "N/A"): tagging an item for
 * that grade with one of them is a mistake. Grade R is 0.
 */
const CAPS_NOT_IN: Record<number, readonly string[]> = {
  0: ['C.7', 'R.3', 'D.4', 'D.5', 'D.6', 'D.10'],
  1: ['D.5', 'D.6', 'D.10'],
  2: ['D.10'],
  3: ['D.10']
};
/** Problems with an item's CAPS codes for its grades (unknown codes, or N/A in a grade). */
export function capsProblems(codes: readonly string[], grades: readonly number[]): string[] {
  const out: string[] = [];
  for (const code of codes) {
    if (!CAPS_CODE.test(code)) {
      out.push(`"${code}" is not a Foundation Phase CAPS code (C.1–7, R.1–7, D.1–10)`);
      continue;
    }
    const off = grades.filter((g) => CAPS_NOT_IN[g]?.includes(code));
    if (off.length)
      out.push(
        `${code} isn't taught in Grade ${off.map((g) => (g === 0 ? 'R' : String(g))).join(', ')} (CAPS: N/A)`
      );
  }
  return out;
}
/** One square on the floor (spec §2: like classroom floor robots). */
export const SQUARE_MM = 150;

export type Heading = 'N' | 'E' | 'S' | 'W';
const HEADINGS: Heading[] = ['N', 'E', 'S', 'W'];
const STEP: Record<Heading, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

export interface Cell {
  col: number;
  row: number;
}
export interface Mission {
  id: string;
  /** Grades it is for: 0 is Grade R (FR-9). */
  grades: number[];
  /** The CAPS term it fits (1–4). */
  term: number;
  /** CAPS codes it practises, e.g. "C.1", "R.6". */
  caps: string[];
  kind: Kind;
  /** How moves are written (FR-10). */
  mode: Mode;
  grid: { cols: number; rows: number };
  /** `outside`: the robot starts just off the board, facing this cell (FR-13 enter). */
  start: { cell: string; heading: Heading; outside?: boolean };
  target: string;
  obstacles: string[];
  /** The cards offered in the palette. */
  blocks: Block[];
  /** The fewest cards that solve it (the "best solution" star), checked at build. */
  best: number;
  /** The picture theme: what the robot is and what it's going to. */
  theme: 'rhino-water' | 'bee-flower' | 'bus-school';
  /**
   * The program the mission starts with (complete, fix, predict, shorten). In "complete", null is
   * a gap to fill with one card; the given cards stay.
   */
  given?: (Block | null)[];
  /**
   * Board features (FR-13, Grade 2). `collect`: things to pick up before the goal counts
   * (`in_order`: in this order, "first the bone, then home"). `no_go`: squares that end the run
   * (fire). `logs`: block walking; a jump goes over one. `tiles`: yellow IF tiles, where a rule
   * card turns the robot. `leave`: the goal is to leave the board from the target square this way.
   */
  collect?: string[];
  in_order?: boolean;
  no_go?: string[];
  logs?: string[];
  tiles?: string[];
  leave?: Heading;
  /** "choose": 2–3 programs; exactly one reaches the goal with the fewest cards. */
  options?: Block[][];
  /**
   * Card limits (FR-14). `cards`: exactly these cards, each used once (a Parsons puzzle), written
   * like "east" or "x3 east" (a repeat number with its card). `max_cards`: at most this many.
   */
  cards?: string[];
  max_cards?: number;
  /** Pattern missions (no board): the task and the row of cards (null: a gap to fill). */
  task?: PatternTask;
  pattern?: (Block | null)[];
}

/** A card written as in mission files ("east", "x3 east") as program blocks. */
export function cardBlocks(card: string): Block[] {
  return card.split(' ').filter(Boolean) as Block[];
}
/** The card a program card is written as in mission files: "x3 east" or "east". */
export const cardToken = (action: Action, times: Block | null): string =>
  times ? `${times} ${action}` : action;

/** The cards of a program, each with its repeat number (the program's indexes it covers). */
export function programCards(
  program: readonly Block[]
): { action: Action; times: Repeat | null; from: number; to: number }[] {
  const out: { action: Action; times: Repeat | null; from: number; to: number }[] = [];
  for (let i = 0; i < program.length; i++) {
    const b = program[i] as Block;
    if (isRepeat(b)) {
      const next = program[i + 1];
      if (next !== undefined && !isRepeat(next)) {
        out.push({ action: next as Action, times: b, from: i, to: i + 1 });
        i++;
      }
      continue;
    }
    out.push({ action: b as Action, times: null, from: i, to: i });
  }
  return out;
}

/**
 * How many of each card are left to use (FR-14): for a Parsons mission, each card in `cards`
 * minus those in the program; null when there's no exact set. `max_cards` is checked with
 * `cardsLeft`.
 */
export function parsonsLeft(
  mission: Mission,
  program: readonly Block[]
): Map<string, number> | null {
  if (!mission.cards) return null;
  const left = new Map<string, number>();
  for (const c of mission.cards) left.set(c, (left.get(c) ?? 0) + 1);
  for (const c of programCards(program)) {
    const k = cardToken(c.action, c.times);
    left.set(k, (left.get(k) ?? 0) - 1);
  }
  return left;
}
/** Cards still allowed under `max_cards`, or null when there's no limit. */
export const cardsLeft = (mission: Mission, program: readonly Block[]): number | null =>
  mission.max_cards === undefined ? null : mission.max_cards - cardCount(program);

/** "B3" → { col: 1, row: 2 } (columns are letters, rows are numbers, A1 top left). */
export function parseCell(name: string): Cell | null {
  const m = /^([A-F])([1-6])$/.exec(name);
  if (!m || !m[1] || !m[2]) return null;
  return { col: m[1].charCodeAt(0) - 65, row: Number(m[2]) - 1 };
}
export const cellName = (c: Cell): string => `${String.fromCharCode(65 + c.col)}${c.row + 1}`;

const repeatCount = (b: Block): number => (b.startsWith('x') ? Number(b.slice(1)) : 0);
export const isRepeat = (b: Block): b is Repeat => b.startsWith('x');
/** The number of cards in a program: a repeat number is part of its card, not a card itself. */
export const cardCount = (program: readonly Block[]): number =>
  program.filter((b) => !isRepeat(b)).length;
const ARROW_HEADING: Record<Arrow, Heading> = { north: 'N', east: 'E', south: 'S', west: 'W' };
const isArrow = (a: Action): a is Arrow => (ARROWS as readonly string[]).includes(a);

/** The actions a row makes, in order, each with the index of the block that made it. */
export function expand(program: readonly Block[]): { action: Action; block: number }[] {
  const out: { action: Action; block: number }[] = [];
  for (let i = 0; i < program.length; i++) {
    const b = program[i] as Block;
    const n = repeatCount(b);
    if (n > 0) {
      const next = program[i + 1];
      // "×N" repeats the next block; another "×" or nothing after it does nothing.
      if (next === undefined || repeatCount(next) > 0) continue;
      for (let k = 0; k < n; k++) out.push({ action: next as Action, block: i + 1 });
      i++;
      continue;
    }
    if (isRule(b)) continue; // a rule takes no step
    out.push({ action: b as Action, block: i });
  }
  return out;
}

export type Outcome = 'reached' | 'bumped' | 'off' | 'not-there' | 'burnt' | 'missed';
export interface Step {
  /** The block lit up while this step runs. */
  block: number;
  action: Action;
  cell: Cell;
  heading: Heading;
  /** The robot tried to move into a rock or off the board and stayed put. */
  blocked?: 'rock' | 'edge';
  /** Things collected so far (bits, by their place in `collect`). */
  got?: number;
}
export interface Run {
  steps: Step[];
  outcome: Outcome;
  /** 0, 1 (reached) or 2 (reached in the fewest blocks). */
  stars: 0 | 1 | 2;
}

/** Where the robot is part-way through a program (for the build's search). */
export interface State {
  cell: Cell;
  heading: Heading;
  /** Things collected (bits, by their place in `collect`). */
  got: number;
}

/** The robot's starting state: off the board, facing in, when `start.outside` (FR-13 enter). */
export function startState(m: Mission): State {
  const c = parseCell(m.start.cell) ?? { col: 0, row: 0 };
  if (!m.start.outside) return { cell: c, heading: m.start.heading, got: 0 };
  const [dx, dy] = STEP[m.start.heading];
  return { cell: { col: c.col - dx, row: c.row - dy }, heading: m.start.heading, got: 0 };
}

const onBoard = (m: Mission, c: Cell) =>
  c.col >= 0 && c.row >= 0 && c.col < m.grid.cols && c.row < m.grid.rows;
const same = (a: Cell, b: Cell) => a.col === b.col && a.row === b.row;

/**
 * Runs a program from a state: one step per action. A bump, the edge or a no-go square ends the
 * run. The goal counts once everything is collected (in order, if asked) and the robot is on the
 * target square, or has left the board from it (`leave`).
 */
export function simulate(
  m: Mission,
  program: readonly Block[],
  from: State = startState(m)
): Run & { end: State; left: boolean } {
  const target = parseCell(m.target);
  if (!target) throw new Error(`mission ${m.id}: bad target`);
  const rocks = new Set(m.obstacles);
  const logs = new Set(m.logs ?? []);
  const fire = new Set(m.no_go ?? []);
  const tiles = new Set(m.tiles ?? []);
  const collect = m.collect ?? [];
  const all = (1 << collect.length) - 1;
  const ruleAt = program.findIndex(isRule);
  const rule = ruleAt >= 0 ? program[ruleAt] : undefined;
  let { cell, heading, got } = from;
  let left = false;
  const steps: Step[] = [];
  const end = (outcome: Outcome): Run & { end: State; left: boolean } => ({
    steps,
    outcome,
    stars: 0,
    end: { cell, heading, got },
    left
  });
  // Landing on a square: collect what's there (the next one, when in order), check for fire, and
  // turn on a yellow tile if a rule says so.
  const land = (block: number, action: Action): Outcome | null => {
    const name = cellName(cell);
    const k = collect.indexOf(name);
    if (k >= 0 && !(got & (1 << k))) {
      const next = collect.findIndex((_, i) => !(got & (1 << i)));
      if (!m.in_order || k === next) got |= 1 << k;
    }
    steps.push({ block, action, cell, heading, got });
    if (fire.has(name)) return 'burnt';
    if (rule && tiles.has(name)) {
      const i = HEADINGS.indexOf(heading);
      heading = HEADINGS[(i + (rule === 'when_right' ? 1 : 3)) % 4] as Heading;
      steps.push({ block: ruleAt, action: rule as Action, cell, heading, got });
    }
    return null;
  };
  const blocked = (next: Cell, jump = false): 'edge' | 'rock' | null =>
    !onBoard(m, next)
      ? 'edge'
      : rocks.has(cellName(next)) || (!jump && logs.has(cellName(next)))
        ? 'rock'
        : null;
  for (const { action, block } of expand(program)) {
    if (action === 'stop') {
      steps.push({ block, action, cell, heading, got });
      break;
    }
    if (action === 'left' || action === 'right' || action === 'around') {
      const i = HEADINGS.indexOf(heading);
      const by = action === 'right' ? 1 : action === 'left' ? 3 : 2;
      heading = HEADINGS[(i + by) % 4] as Heading;
      steps.push({ block, action, cell, heading, got });
      continue;
    }
    if (action === 'forward' || action === 'back' || action === 'jump' || isArrow(action)) {
      if (isArrow(action)) heading = ARROW_HEADING[action];
      const [dx, dy] = STEP[heading];
      const sign = action === 'back' ? -1 : 1;
      const by = action === 'jump' ? 2 : 1;
      const slide = isArrow(action) && m.mode === 'arrows-slide';
      // Leaving the board from the target square, the way the mission says (FR-13 leave).
      const next = { col: cell.col + dx * sign * by, row: cell.row + dy * sign * by };
      if (
        m.leave &&
        by === 1 &&
        sign === 1 &&
        heading === m.leave &&
        same(cell, target) &&
        !onBoard(m, next)
      ) {
        cell = next;
        left = true;
        steps.push({ block, action, cell, heading, got });
        break;
      }
      if (action === 'jump') {
        const mid = { col: cell.col + dx, row: cell.row + dy };
        // Over a log (or an empty square), never over a rock; and never landing on a log.
        const hit = rocks.has(cellName(mid)) ? 'rock' : blocked(next);
        if (hit) {
          steps.push({ block, action, cell, heading, got, blocked: hit });
          return end(hit === 'edge' ? 'off' : 'bumped');
        }
        cell = next;
        const out = land(block, action);
        if (out) return end(out);
        continue;
      }
      let moved = false;
      for (;;) {
        const step = { col: cell.col + dx * sign, row: cell.row + dy * sign };
        // Coming in from outside the board: the first square is always open.
        const hit = !onBoard(m, cell) && onBoard(m, step) ? null : blocked(step);
        if (hit && slide) break; // Grade R: an arrow moves until something stops it.
        if (hit) {
          steps.push({ block, action, cell, heading, got, blocked: hit });
          return end(hit === 'edge' ? 'off' : 'bumped');
        }
        cell = step;
        moved = true;
        const out = land(block, action);
        if (out) return end(out);
        if (!slide) break;
      }
      // Facing the arrow even when it couldn't move: show the turn.
      if (slide && !moved) steps.push({ block, action, cell, heading, got });
      continue;
    }
    steps.push({ block, action, cell, heading, got });
  }
  const there = m.leave ? left : same(cell, target);
  const outcome: Outcome = there ? (got === all ? 'reached' : 'missed') : 'not-there';
  return { ...end(outcome), outcome };
}

/** Runs a program on a mission: one step per action; a bump ends the run. */
export function runJunior(mission: Mission, program: readonly Block[]): Run {
  const { steps, outcome } = simulate(mission, program);
  const stars = outcome === 'reached' ? (cardCount(program) <= mission.best ? 2 : 1) : 0;
  return { steps, outcome, stars };
}

/**
 * The fewest cards that reach the goal with the mission's cards, or null if it can't be reached
 * (search over squares, headings and things collected; a card with its repeat number counts as
 * one card, and a rule card counts once).
 */
export function fewestBlocks(mission: Mission): number | null {
  const moves = mission.blocks.filter(
    (b): b is Action => MOVES.includes(b as Action) && !isRule(b)
  );
  const repeats = [1, ...mission.blocks.map(repeatCount).filter((n) => n > 0)];
  const rules: Block[][] = [[], ...mission.blocks.filter(isRule).map((r) => [r])];
  let best: number | null = null;
  for (const rule of rules) {
    const first = startState(mission);
    const key = (s: State) => `${s.cell.col},${s.cell.row}${s.heading}${s.got}`;
    const seen = new Map<string, number>([[key(first), rule.length]]);
    // Every card costs 1, so a simple sorted frontier is enough for boards this small.
    const frontier: (State & { cost: number })[] = [{ ...first, cost: rule.length }];
    while (frontier.length) {
      frontier.sort((a, b) => a.cost - b.cost);
      const s = frontier.shift();
      if (!s || (best !== null && s.cost >= best)) break;
      for (const move of moves) {
        for (const n of repeats) {
          const card: Block[] = n > 1 ? [`x${n}` as Repeat, move] : [move];
          const run = simulate(mission, [...rule, ...card], s);
          if (run.outcome === 'bumped' || run.outcome === 'off' || run.outcome === 'burnt')
            continue;
          const cost = s.cost + 1;
          if (run.outcome === 'reached') {
            if (best === null || cost < best) best = cost;
            continue;
          }
          const k = key(run.end);
          if ((seen.get(k) ?? Infinity) <= cost) continue;
          seen.set(k, cost);
          frontier.push({ ...run.end, cost });
        }
      }
    }
  }
  return best;
}

const reaches = (m: Mission, program: readonly Block[]) =>
  runJunior(m, program).outcome === 'reached';

/** Every ordering of a list (Parsons puzzles have at most 8 cards: 40 320 orders). */
function* orders<T>(items: readonly T[]): Generator<T[]> {
  if (items.length <= 1) {
    yield [...items];
    return;
  }
  for (let i = 0; i < items.length; i++) {
    // The same card twice: one order is enough.
    if (items.findIndex((x) => JSON.stringify(x) === JSON.stringify(items[i])) !== i) continue;
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const o of orders(rest)) yield [items[i] as T, ...o];
  }
}

/** Every way to fill the gaps of a "complete" program with one card from the palette each. */
function* fills(m: Mission): Generator<Block[]> {
  const given = m.given ?? [];
  const moves = m.blocks.filter((b) => !isRepeat(b));
  const repeats = m.blocks.filter(isRepeat);
  const choices: Block[][] = moves.flatMap((b) =>
    MOVES.includes(b as Action) ? [[b], ...repeats.map((x) => [x, b])] : [[b]]
  );
  const gaps = given.flatMap((b, i) => (b === null ? [i] : []));
  const pick = (k: number, acc: Block[][]): Block[][][] =>
    k === gaps.length ? [acc] : choices.flatMap((c) => pick(k + 1, [...acc, c]));
  for (const chosen of pick(0, [])) {
    let g = 0;
    yield given.flatMap((b) => (b === null ? (chosen[g++] ?? []) : [b]));
  }
}

/** Does a filled-in program keep every given card of a "complete" mission, in its place? */
export function keepsGiven(m: Mission, program: readonly Block[]): boolean {
  const given = m.given ?? [];
  const cards = programCards(program);
  const want = programCards(given.filter((b): b is Block => b !== null));
  // Walk the program: given cards must appear in order, one gap card between them per null.
  let ci = 0;
  let wi = 0;
  for (let i = 0; i < given.length; i++) {
    if (given[i] === null) {
      ci++;
      continue;
    }
    if (isRepeat(given[i] as Block)) continue;
    const c = cards[ci];
    const w = want[wi];
    if (!c || !w || c.action !== w.action || c.times !== w.times) return false;
    ci++;
    wi++;
  }
  return ci === cards.length;
}

/** The right option of a "choose" mission: the one that reaches the goal with the fewest cards. */
export function chooseAnswer(m: Mission): number | null {
  const ok = (m.options ?? [])
    .map((o, i) => ({ i, n: cardCount(o), reached: reaches(m, o) }))
    .filter((o) => o.reached);
  if (ok.length === 0) return null;
  const fewest = Math.min(...ok.map((o) => o.n));
  const best = ok.filter((o) => o.n === fewest);
  return best.length === 1 ? (best[0]?.i ?? null) : null;
}

/** Where the given program of a "predict" mission ends. */
export function predictAnswer(m: Mission): Cell | null {
  const run = runJunior(
    m,
    (m.given ?? []).filter((b): b is Block => b !== null)
  );
  if (run.outcome === 'bumped' || run.outcome === 'off') return null;
  return run.steps.at(-1)?.cell ?? parseCell(m.start.cell);
}

/** Problems with the parts that depend on the mission's kind and card limits (FR-12, FR-14). */
function kindProblems(m: Mission, id: string): string[] {
  const p: string[] = [];
  const given = m.given;
  const needsGiven = ['complete', 'fix', 'predict', 'shorten'].includes(m.kind);
  if (needsGiven && (!Array.isArray(given) || given.length === 0)) {
    return [`${id}: a "${m.kind}" mission needs "given", the program it starts with`];
  }
  if (!needsGiven && given !== undefined)
    p.push(`${id}: only complete, fix, predict and shorten missions have "given"`);
  if (m.kind === 'choose') {
    if (!Array.isArray(m.options) || m.options.length < 2 || m.options.length > 3) {
      return [...p, `${id}: a "choose" mission needs 2 or 3 "options"`];
    }
  } else if (m.options !== undefined) p.push(`${id}: only choose missions have "options"`);
  const known = (b: unknown) => b === null || BLOCKS.includes(b as Block);
  for (const prog of [...(given ? [given] : []), ...(m.options ?? [])]) {
    if (!prog.every(known)) p.push(`${id}: programs must use cards from ${BLOCKS.join(', ')}`);
  }
  if (m.cards !== undefined && m.max_cards !== undefined)
    p.push(`${id}: give either "cards" (exact set) or "max_cards", not both`);
  if (m.cards !== undefined) {
    if (!Array.isArray(m.cards) || m.cards.length < 2 || m.cards.length > 8)
      p.push(`${id}: "cards" lists 2 to 8 cards`);
    else if (
      !m.cards.every((c) => {
        const bs = cardBlocks(c);
        return (
          (bs.length === 1 && m.blocks.includes(bs[0] as Block) && !isRepeat(bs[0] as Block)) ||
          (bs.length === 2 &&
            isRepeat(bs[0] as Block) &&
            m.blocks.includes(bs[1] as Block) &&
            MOVES.includes(bs[1] as Action))
        );
      })
    )
      p.push(`${id}: every card in "cards" is a palette card, or "xN card" for a move`);
  }
  if (m.max_cards !== undefined && (!Number.isInteger(m.max_cards) || m.max_cards < 1))
    p.push(`${id}: "max_cards" is a whole number from 1`);
  if (p.length) return p;

  const best = m.best;
  switch (m.kind) {
    case 'build': {
      if (m.cards) {
        const all = m.cards.map(cardBlocks);
        let solved = false;
        for (const o of orders(all)) {
          if (reaches(m, o.flat())) {
            solved = true;
            break;
          }
        }
        if (!solved) p.push(`${id}: no order of the given "cards" reaches the goal`);
        if (best !== m.cards.length)
          p.push(`${id}: "best" must be the number of cards (${m.cards.length})`);
        return p;
      }
      break;
    }
    case 'complete': {
      const gaps = (given ?? []).filter((b) => b === null).length;
      if (gaps < 1 || gaps > 3) return [`${id}: a "complete" program has 1 to 3 gaps (null)`];
      let solved = false;
      for (const f of fills(m)) {
        if (reaches(m, f)) {
          solved = true;
          break;
        }
      }
      if (!solved) p.push(`${id}: no way to fill the gaps reaches the goal`);
      const n = cardCount((given ?? []).filter((b): b is Block => b !== null)) + gaps;
      if (best !== n) p.push(`${id}: "best" must be the number of cards when filled (${n})`);
      return p;
    }
    case 'fix': {
      if ((given ?? []).includes(null)) return [`${id}: a "fix" program has no gaps`];
      if (reaches(m, given as Block[]))
        p.push(`${id}: the program to fix already reaches the goal`);
      break;
    }
    case 'shorten': {
      if ((given ?? []).includes(null)) return [`${id}: a "shorten" program has no gaps`];
      if (!reaches(m, given as Block[]))
        p.push(`${id}: the program to shorten must reach the goal`);
      else if (cardCount(given as Block[]) <= best)
        p.push(`${id}: the program to shorten must have more cards than "best"`);
      break;
    }
    case 'predict': {
      if ((given ?? []).includes(null)) return [`${id}: a "predict" program has no gaps`];
      const end = predictAnswer(m);
      if (!end) return [`${id}: the program to predict must not bump`];
      if (cellName(end) !== m.target)
        p.push(`${id}: "target" must be where the program ends (${cellName(end)})`);
      const n = cardCount(given as Block[]);
      if (best !== n) p.push(`${id}: "best" must be the number of cards in "given" (${n})`);
      return p;
    }
    case 'choose': {
      const answer = chooseAnswer(m);
      if (answer === null)
        return [`${id}: exactly one option must reach the goal with the fewest cards`];
      const n = cardCount(m.options?.[answer] ?? []);
      if (best !== n) p.push(`${id}: "best" must be the right option's number of cards (${n})`);
      return p;
    }
  }
  if (m.max_cards !== undefined && best > m.max_cards)
    p.push(`${id}: "max_cards" (${m.max_cards}) is fewer than the fewest cards (${best})`);
  return p;
}

/** Problems with the board features (FR-13): squares on the board, not on top of each other. */
function featureProblems(
  m: Partial<Mission>,
  id: string,
  inGrid: (name: unknown) => boolean
): string[] {
  const p: string[] = [];
  const lists: [string, unknown][] = [
    ['collect', m.collect],
    ['no_go', m.no_go],
    ['logs', m.logs],
    ['tiles', m.tiles]
  ];
  const taken = new Map<string, string>();
  for (const o of Array.isArray(m.obstacles) ? m.obstacles : []) taken.set(o, 'obstacles');
  for (const [name, list] of lists) {
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length === 0 || !list.every(inGrid)) {
      p.push(`${id}: ${name} must list squares on the board`);
      continue;
    }
    for (const c of list as string[]) {
      const other = taken.get(c);
      if (other) p.push(`${id}: ${c} is in both ${other} and ${name}`);
      taken.set(c, name);
    }
  }
  for (const c of [m.target, m.start?.cell]) {
    const on = c ? taken.get(c) : undefined;
    if (c && on && on !== 'tiles' && on !== 'collect' && on !== 'obstacles')
      p.push(`${id}: no ${on} on the start or the target`);
  }
  if (m.in_order !== undefined && !(m.collect && m.collect.length > 1))
    p.push(`${id}: in_order needs at least two things in collect`);
  const turnsOnly = m.mode === 'turns';
  if ((m.logs || m.tiles || m.blocks?.includes('jump')) && !turnsOnly)
    p.push(`${id}: logs, jumps and IF tiles are for Grade 2 (mode "turns")`);
  const rules = (m.blocks ?? []).filter(isRule);
  if (m.tiles && rules.length === 0)
    p.push(`${id}: IF tiles need a rule card (when_left or when_right) in the blocks`);
  if (rules.length && !m.tiles) p.push(`${id}: rule cards need yellow tiles to act on`);
  const t = typeof m.target === 'string' ? parseCell(m.target) : null;
  if (m.leave !== undefined) {
    const [dx, dy] = STEP[m.leave] ?? [0, 0];
    const out = t && m.grid && !inGrid(cellName({ col: t.col + dx, row: t.row + dy }));
    if (!HEADINGS.includes(m.leave) || !out)
      p.push(`${id}: leave must point off the board from the target square`);
  }
  if (m.start?.outside) {
    const c = parseCell(m.start.cell);
    const [dx, dy] = STEP[m.start.heading] ?? [0, 0];
    if (!c || inGrid(cellName({ col: c.col - dx, row: c.row - dy })))
      p.push(`${id}: a start outside must be on the edge, facing into the board`);
  }
  return p;
}

/**
 * The shortest repeat (2 or more cards, seen at least twice) that the known cards of a row fit,
 * or null. Gaps (null) fit anything.
 */
export function patternPeriod(row: readonly (Block | null)[]): number | null {
  for (let p = 2; p * 2 <= row.length; p++) {
    const unit: (Block | null)[] = Array.from({ length: p }, () => null);
    let fits = true;
    row.forEach((b, i) => {
      if (b === null || !fits) return;
      const u = unit[i % p];
      if (u === null || u === undefined) unit[i % p] = b;
      else if (u !== b) fits = false;
    });
    if (fits && unit.every((u) => u !== null)) return p;
  }
  return null;
}

/** The completed row of a "complete" pattern, or null when the gaps can't be filled one way. */
export function patternCompletion(row: readonly (Block | null)[]): Block[] | null {
  const p = patternPeriod(row);
  if (p === null) return null;
  const unit = Array.from({ length: p }, (_, k) => row.find((b, i) => i % p === k && b !== null));
  return row.map((b, i) => b ?? (unit[i % p] as Block));
}

/** "error": the one card that breaks the row's repeat (changing it makes a pattern), or null. */
export function patternError(row: readonly Block[]): number | null {
  if (patternPeriod(row) !== null) return null;
  const fixes = row
    .map((_, i) => i)
    .filter((i) => patternPeriod(row.map((b, k) => (k === i ? null : b))) !== null);
  return fixes.length === 1 ? (fixes[0] ?? null) : null;
}

/** "make": is the learner's row a repeating pattern (a unit of 2 or more, seen whole twice or more)? */
export function isPattern(row: readonly Block[]): boolean {
  const p = patternPeriod(row);
  return row.length >= 4 && p !== null && row.length % p === 0;
}

/** Is the learner's answer right? A row of cards (copy, complete, make) or the tapped card (error). */
export function checkPattern(m: Mission, answer: readonly Block[] | number): boolean {
  const row = m.pattern ?? [];
  switch (m.task) {
    case 'copy':
      return Array.isArray(answer) && answer.join() === row.join();
    case 'complete': {
      const want = patternCompletion(row);
      return Array.isArray(answer) && want !== null && answer.join() === want.join();
    }
    case 'error':
      return answer === patternError(row as Block[]);
    case 'make':
      return Array.isArray(answer) && isPattern(answer);
    default:
      return false;
  }
}

/** Problems with a pattern mission (FR-12 `pattern`). */
function patternProblems(m: Partial<Mission>, id: string): string[] {
  const p: string[] = [];
  if (!PATTERN_TASKS.includes(m.task as PatternTask))
    return [`${id}: a pattern mission needs task: ${PATTERN_TASKS.join(', ')}`];
  const row = m.pattern ?? [];
  const blocks = m.blocks ?? [];
  if (m.task === 'make') {
    if (m.pattern !== undefined) p.push(`${id}: a "make" pattern starts empty (no "pattern")`);
    if (m.best !== 4) p.push(`${id}: "best" is 4 for "make" (the shortest pattern: two of two)`);
    return p;
  }
  if (!Array.isArray(m.pattern) || row.length < 4 || row.length > 12)
    return [`${id}: "pattern" is a row of 4 to 12 cards`];
  if (!row.every((b) => b === null || blocks.includes(b)))
    p.push(`${id}: the pattern's cards must be in the palette`);
  const gaps = row.filter((b) => b === null).length;
  if (m.task === 'complete' ? gaps < 1 || gaps > 3 : gaps > 0)
    p.push(
      m.task === 'complete'
        ? `${id}: a "complete" pattern has 1 to 3 gaps (null)`
        : `${id}: only "complete" patterns have gaps`
    );
  if (p.length) return p;
  if (m.task === 'copy' && patternPeriod(row) === null)
    p.push(`${id}: the row to copy must be a repeating pattern`);
  if (m.task === 'complete' && patternCompletion(row) === null)
    p.push(`${id}: the gaps can't be filled one way from the pattern`);
  if (m.task === 'error' && patternError(row as Block[]) === null)
    p.push(`${id}: exactly one card must break the pattern`);
  if (m.best !== row.length) p.push(`${id}: "best" is the row's length (${row.length})`);
  return p;
}

/** Problems with a mission file (the build fails on any). */
export function missionProblems(raw: unknown, id: string): string[] {
  const p: string[] = [];
  const m = raw as Partial<Mission>;
  if (!m || typeof m !== 'object') return [`${id}: not an object`];
  if (m.id !== id) p.push(`${id}: "id" must be the file name`);
  if (
    !Array.isArray(m.grades) ||
    m.grades.length === 0 ||
    !m.grades.every((g) => Number.isInteger(g) && g >= 0 && g <= 3)
  ) {
    p.push(`${id}: grades must be a list of 0 (Grade R) to 3`);
  }
  if (!Number.isInteger(m.term) || (m.term as number) < 1 || (m.term as number) > 4) {
    p.push(`${id}: term must be 1 to 4`);
  }
  if (!Array.isArray(m.caps) || m.caps.length === 0) {
    p.push(`${id}: caps must list at least one CAPS code, e.g. "C.1"`);
  } else {
    for (const problem of capsProblems(
      m.caps.map((c) => String(c)),
      Array.isArray(m.grades) ? m.grades : []
    ))
      p.push(`${id}: ${problem}`);
  }
  if (!KINDS.includes(m.kind as Kind)) p.push(`${id}: kind must be ${KINDS.join(', ')}`);
  if (!MODES.includes(m.mode as Mode)) p.push(`${id}: mode must be ${MODES.join(', ')}`);
  // Pattern missions have no board: a row of cards instead.
  if (m.kind === 'pattern') {
    if (m.grid || m.start || m.target)
      p.push(`${id}: a pattern mission has no board (grid, start, target)`);
    if (!['rhino-water', 'bee-flower', 'bus-school'].includes(m.theme as string))
      p.push(`${id}: theme must be rhino-water, bee-flower or bus-school`);
    if (
      !Array.isArray(m.blocks) ||
      m.blocks.length < 2 ||
      !m.blocks.every((b) => BLOCKS.includes(b) && !isRepeat(b))
    )
      p.push(`${id}: blocks must be 2 or more picture cards (no repeat numbers)`);
    return p.length ? p : patternProblems(m, id);
  }
  const g = m.grid;
  if (
    !g ||
    !Number.isInteger(g.cols) ||
    !Number.isInteger(g.rows) ||
    g.cols < 3 ||
    g.rows < 3 ||
    g.cols > 6 ||
    g.rows > 6
  ) {
    p.push(`${id}: grid must be 3×3 to 6×6`);
  }
  const inGrid = (name: unknown) => {
    const c = typeof name === 'string' ? parseCell(name) : null;
    return c !== null && g !== undefined && c.col < g.cols && c.row < g.rows;
  };
  if (!m.start || !inGrid(m.start.cell) || !HEADINGS.includes(m.start.heading as Heading)) {
    p.push(`${id}: start needs a cell on the board and a heading N, E, S or W`);
  }
  if (!inGrid(m.target)) p.push(`${id}: target must be a cell on the board`);
  if (!Array.isArray(m.obstacles) || !m.obstacles.every(inGrid)) {
    p.push(`${id}: obstacles must be cells on the board`);
  } else if (
    m.obstacles.includes(m.target as string) ||
    m.obstacles.includes(m.start?.cell as string)
  ) {
    p.push(`${id}: no rock on the start or the target`);
  }
  p.push(...featureProblems(m, id, inGrid));
  if (
    !Array.isArray(m.blocks) ||
    m.blocks.length === 0 ||
    !m.blocks.every((b) => BLOCKS.includes(b))
  ) {
    p.push(`${id}: blocks must be from ${BLOCKS.join(', ')}`);
  } else if (MODES.includes(m.mode as Mode)) {
    const allowed = MODE_BLOCKS[m.mode as Mode];
    const wrong = m.blocks.filter((b) => !allowed.includes(b));
    if (wrong.length) p.push(`${id}: ${String(m.mode)} missions can't use ${wrong.join(', ')}`);
  }
  if (!['rhino-water', 'bee-flower', 'bus-school'].includes(m.theme as string)) {
    p.push(`${id}: theme must be rhino-water, bee-flower or bus-school`);
  }
  if (p.length) return p;
  const byKind = kindProblems(m as Mission, id);
  if (byKind.length) return byKind;
  // Complete, predict, choose and Parsons missions are checked by their kind above.
  if (
    m.kind === 'complete' ||
    m.kind === 'predict' ||
    m.kind === 'choose' ||
    (m.kind === 'build' && m.cards)
  )
    return p;
  const fewest = fewestBlocks(m as Mission);
  if (fewest === null) p.push(`${id}: the target can't be reached with these blocks`);
  else if (fewest !== m.best)
    p.push(`${id}: "best" is ${String(m.best)} but the fewest cards is ${fewest}`);
  else if (fewest > MAX_BLOCKS) p.push(`${id}: needs more than ${MAX_BLOCKS} cards`);
  return p;
}

export type RobotStep =
  { drive: number } | { turn: 90 | -90 } | { wait: number } | { beep: true } | { light: true };

/**
 * The program as robot calls for the real cart (FR-5): drive whole squares, turn 90°. Worked out
 * from the run itself, so direction arrows and Grade R slides become "turn to face, then drive".
 */
export function robotSteps(mission: Mission, program: readonly Block[]): RobotStep[] {
  const out: RobotStep[] = [];
  let cell = parseCell(mission.start.cell) ?? { col: 0, row: 0 };
  let heading = mission.start.heading;
  for (const step of runJunior(mission, program).steps) {
    if (step.action === 'wait') out.push({ wait: 1000 });
    if (step.action === 'beep') out.push({ beep: true });
    if (step.action === 'light') out.push({ light: true });
    const turn = (HEADINGS.indexOf(step.heading) - HEADINGS.indexOf(heading) + 4) % 4;
    if (turn === 1) out.push({ turn: 90 });
    if (turn === 3) out.push({ turn: -90 });
    if (turn === 2) out.push({ turn: 90 }, { turn: 90 });
    heading = step.heading;
    const moved = Math.abs(step.cell.col - cell.col) + Math.abs(step.cell.row - cell.row);
    // A jump drives two squares; everything else one at a time.
    for (let k = 0; k < moved; k++)
      out.push({ drive: step.action === 'back' ? -SQUARE_MM : SQUARE_MM });
    cell = step.cell;
  }
  return out;
}
