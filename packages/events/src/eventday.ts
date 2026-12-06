// Running the event (event builder EV-13 to EV-16, EV-21, EV-22): the inspection checklist's
// result, practice slots, pairs on boards, the qualifying ranking with its tie-breakers and the
// knockout by score. Pure and seeded, used by the dry run, the event-day screens and the database
// checks' tests, so every draw and ranking can be shown again and audited.
import type { InspectionItem, QUALIFYING_TIEBREAKS } from './blocks';
import { random } from './random';

// --- Inspection (EV-14) ---------------------------------------------------------------------------

/** An inspector's answer per item: yes/no, or the measured number (null when not checked yet). */
export type InspectionAnswers = Record<string, boolean | number | null | undefined>;

export interface InspectionResult {
  /** "passed", "fix" (come back after fixing; attempts left), "failed", or "incomplete". */
  result: 'passed' | 'fix' | 'failed' | 'incomplete';
  /** Items that fail the robot. */
  failing: string[];
  /** Items that don't fail the robot but need fixing (a note for the team). */
  notes: string[];
  /** Items not answered yet. */
  missing: string[];
}

/** Whether one item's answer is within the rules. */
export function itemOk(item: InspectionItem, answer: boolean | number): boolean {
  if (item.kind === 'yes_no') return answer === true;
  if (typeof answer !== 'number' || !Number.isFinite(answer)) return false;
  return (
    (item.min === undefined || answer >= item.min) && (item.max === undefined || answer <= item.max)
  );
}

/** The inspection's result from the answers, on the given attempt (1 is the first). */
export function inspect(
  items: readonly InspectionItem[],
  answers: InspectionAnswers,
  attempt: number,
  attempts: number
): InspectionResult {
  const failing: string[] = [];
  const notes: string[] = [];
  const missing: string[] = [];
  for (const item of items) {
    const a = answers[item.id];
    if (a === null || a === undefined) missing.push(item.id);
    else if (!itemOk(item, a)) (item.fails ? failing : notes).push(item.id);
  }
  const result =
    missing.length > 0
      ? 'incomplete'
      : failing.length === 0
        ? 'passed'
        : attempt < attempts
          ? 'fix'
          : 'failed';
  return { result, failing, notes, missing };
}

// --- Practice slots (EV-15) ----------------------------------------------------------------------

export interface PracticeSettings {
  boards: number;
  slot_minutes: number;
  slots_per_team: number;
}

export interface Slot {
  board: number;
  /** Minutes from the start of practice. */
  start: number;
  team: string;
}

/**
 * Practice slots for the teams present, in order: each team's slots spread out (everyone's first
 * slot before anyone's second), filling the boards side by side. An absent team's slot passes to
 * the next team, so leaving it out moves everyone after it forward.
 */
export function practiceSlots(
  teams: readonly string[],
  absent: ReadonlySet<string>,
  s: PracticeSettings
): Slot[] {
  const here = teams.filter((x) => !absent.has(x));
  const queue: string[] = [];
  for (let k = 0; k < s.slots_per_team; k++) queue.push(...here);
  return queue.map((team, i) => ({
    board: (i % s.boards) + 1,
    start: Math.floor(i / s.boards) * s.slot_minutes,
    team
  }));
}

// --- Pairs on boards (EV-16) ----------------------------------------------------------------------

export interface BoardSettings {
  boards: number;
  per_board: number;
  pairing: 'random_balanced' | 'in_order';
  rotate: boolean;
}

export interface Heat {
  /** Which wave of the round (more pairs than boards means several waves), from 1. */
  wave: number;
  board: number;
  a: string;
  /** The team on the other half, or null (playing alone). */
  b: string | null;
}

/** What earlier rounds left behind: pairs already played and byes already had. */
export interface PairingHistory {
  met: Set<string>;
  alone: Map<string, number>;
}

export const emptyHistory = (): PairingHistory => ({ met: new Set(), alone: new Map() });
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Pairs everyone in order with no pair from `met` when that is possible (a short search), else
 * the drawn order's neighbours with as few repeats as the greedy pass finds.
 */
function freshPairs(order: readonly string[], met: ReadonlySet<string>): [string, string][] {
  let steps = 0;
  const search = (left: readonly string[]): [string, string][] | null => {
    if (left.length === 0) return [];
    if (++steps > 20_000) return null;
    const [a, ...rest] = left as [string, ...string[]];
    for (const b of rest) {
      if (met.has(pairKey(a, b))) continue;
      const found = search(rest.filter((x) => x !== b));
      if (found) return [[a, b], ...found];
    }
    return null;
  };
  const found = search(order);
  if (found) return found;
  const left = [...order];
  const out: [string, string][] = [];
  while (left.length > 0) {
    const a = left.shift() as string;
    const fresh = left.findIndex((b) => !met.has(pairKey(a, b)));
    const [b] = left.splice(fresh >= 0 ? fresh : 0, 1) as [string];
    out.push([a, b]);
  }
  return out;
}

/**
 * One round's heats. One team per board: everyone plays alone. Two per board (paired halves):
 * random balanced pairing draws the order from the seed, avoids pairs already played while
 * another is possible, and gives the odd team out (if any) to whoever has played alone least.
 * With rotation, teams move one board along each round. The history is updated.
 */
export function pairRound(
  teams: readonly string[],
  s: BoardSettings,
  seed: number,
  round: number,
  history: PairingHistory
): Heat[] {
  let order = [...teams];
  if (s.pairing === 'random_balanced') {
    const rnd = random(seed * 7919 + round);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j] as string, order[i] as string];
    }
  }
  const pairs: [string, string | null][] = [];
  if (s.per_board === 1) for (const x of order) pairs.push([x, null]);
  else {
    if (order.length % 2 === 1) {
      // The team that has played alone least (first in the drawn order among equals) sits out.
      const odd = [...order].sort(
        (x, y) => (history.alone.get(x) ?? 0) - (history.alone.get(y) ?? 0)
      )[0] as string;
      order = order.filter((x) => x !== odd);
      pairs.push([odd, null]);
    }
    pairs.push(...freshPairs(order, history.met));
  }
  const shift = s.rotate ? round - 1 : 0;
  return pairs.map(([a, b], i) => {
    if (b === null) history.alone.set(a, (history.alone.get(a) ?? 0) + 1);
    else history.met.add(pairKey(a, b));
    return { wave: Math.floor(i / s.boards) + 1, board: ((i + shift) % s.boards) + 1, a, b };
  });
}

// --- Qualifying ranking (EV-21) -------------------------------------------------------------------

export interface QualifyingSettings {
  rounds: number;
  rank_by: 'best' | 'sum' | 'average' | 'best_n';
  best_n: number;
  tiebreak: (typeof QUALIFYING_TIEBREAKS)[number][];
}

export interface QualifyingRow {
  team: string;
  /** Each round's points, null when the team was absent from it. */
  rounds: (number | null)[];
  /** Penalties counted over all rounds. */
  penalties: number;
}

export interface Ranked {
  team: string;
  place: number;
  /** What the ranking compares (best, sum, average or best n). */
  value: number;
  /** The tie-breaker that put this team below the one above, if they were level. */
  decidedBy: string | null;
}

const played = (r: QualifyingRow) => r.rounds.filter((x): x is number => x !== null);

/** A row's ranking value. Absent rounds count as nothing (and as 0 in an average). */
export function rankValue(r: QualifyingRow, s: QualifyingSettings): number {
  const xs = played(r).sort((a, b) => b - a);
  const sum = (ys: number[]) => ys.reduce((n, y) => n + y, 0);
  switch (s.rank_by) {
    case 'best':
      return xs[0] ?? 0;
    case 'sum':
      return sum(xs);
    case 'average':
      return s.rounds > 0 ? Math.round((sum(xs) / s.rounds) * 100) / 100 : 0;
    case 'best_n':
      return sum(xs.slice(0, s.best_n));
  }
}

/**
 * The qualifying ranking: by the ranking value, then each tie-breaker in order (higher highest
 * round, higher total, fewer absences, fewer penalties, then a draw by lot from the seed). Teams
 * still level after every tie-breaker share a place.
 */
export function rankQualifying(
  rows: readonly QualifyingRow[],
  s: QualifyingSettings,
  seed: number
): Ranked[] {
  const rnd = random(seed * 104729 + 17);
  const lot = new Map(rows.map((r) => [r.team, rnd()]));
  const keys = (r: QualifyingRow): Record<string, number> => {
    const xs = played(r);
    return {
      highest_round: Math.max(0, ...xs),
      total: xs.reduce((n, y) => n + y, 0),
      fewest_absences: -(r.rounds.length - xs.length),
      fewest_penalties: -r.penalties,
      lot: lot.get(r.team) ?? 0
    };
  };
  const list = rows.map((r) => ({ r, value: rankValue(r, s), k: keys(r) }));
  const compare = (x: (typeof list)[number], y: (typeof list)[number]) => {
    if (y.value !== x.value) return y.value - x.value;
    for (const tb of s.tiebreak) {
      const d = (y.k[tb] ?? 0) - (x.k[tb] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  };
  list.sort(compare);
  const out: Ranked[] = [];
  list.forEach((x, i) => {
    const prev = list[i - 1];
    const level = prev !== undefined && compare(prev, x) === 0;
    let decidedBy: string | null = null;
    if (prev && !level && prev.value === x.value)
      decidedBy = s.tiebreak.find((tb) => (prev.k[tb] ?? 0) !== (x.k[tb] ?? 0)) ?? null;
    out.push({
      team: x.r.team,
      place: level ? (out[i - 1]?.place ?? i + 1) : i + 1,
      value: x.value,
      decidedBy
    });
  });
  return out;
}

// --- Knockout by score (EV-22) -------------------------------------------------------------------

/** Seeds for a knockout of `n` (a power of two): 1 v n, and so on, top seeds apart. */
export function seedOrder(n: number): number[] {
  let order = [1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((x) => [x, size + 1 - x]);
  }
  return order;
}

/** The first knockout round's pairs from the ranking (crossed: 1 v last, 2 v second last…). */
export function crossedPairs(ranked: readonly string[], advance: number): [string, string][] {
  const order = seedOrder(advance);
  const out: [string, string][] = [];
  for (let i = 0; i < order.length; i += 2) {
    const a = ranked[(order[i] as number) - 1];
    const b = ranked[(order[i + 1] as number) - 1];
    if (a !== undefined && b !== undefined) out.push([a, b]);
  }
  return out;
}

export interface KnockoutHeat {
  stage: string;
  a: string;
  b: string;
  scores: [number, number];
  /** The replay's scores when the first heat was a tie. */
  replay: [number, number] | null;
  winner: string;
  /** How it was decided: "score", "replay" or "rank" (the better qualifying rank). */
  by: 'score' | 'replay' | 'rank';
}

/** Who wins a heat: the higher score; a tie is replayed; still tied, the better rank (lower). */
export function heatWinner(
  a: { team: string; rank: number },
  b: { team: string; rank: number },
  scores: [number, number],
  replay: [number, number] | null
): { winner: string; by: KnockoutHeat['by'] } | 'replay' {
  if (scores[0] !== scores[1])
    return { winner: scores[0] > scores[1] ? a.team : b.team, by: 'score' };
  if (!replay) return 'replay';
  if (replay[0] !== replay[1])
    return { winner: replay[0] > replay[1] ? a.team : b.team, by: 'replay' };
  return { winner: a.rank < b.rank ? a.team : b.team, by: 'rank' };
}

const STAGES: Record<number, string> = {
  2: 'Final',
  4: 'Semi-final',
  8: 'Quarter-final',
  16: 'Round of 16'
};

/**
 * Plays a knockout from the ranking with `play` giving each heat's two scores. Returns the heats
 * in order and the top places (1st to 4th; 3rd and 4th from the third-place match when there is
 * one, else both semi-final losers share 3rd).
 */
export function playKnockout(
  ranked: readonly string[],
  s: { advance: number; third_place: boolean },
  play: (a: string, b: string, stage: string) => [number, number]
): { heats: KnockoutHeat[]; places: { team: string; place: number }[] } {
  const rank = new Map(ranked.map((x, i) => [x, i + 1]));
  const heats: KnockoutHeat[] = [];
  const run = (a: string, b: string, stage: string) => {
    const scores = play(a, b, stage);
    const ra = { team: a, rank: rank.get(a) ?? 99 };
    const rb = { team: b, rank: rank.get(b) ?? 99 };
    let w = heatWinner(ra, rb, scores, null);
    let replay: [number, number] | null = null;
    if (w === 'replay') {
      replay = play(a, b, `${stage} (replay)`);
      w = heatWinner(ra, rb, scores, replay) as Exclude<typeof w, 'replay'>;
    }
    heats.push({ stage, a, b, scores, replay, winner: w.winner, by: w.by });
    return { winner: w.winner, loser: w.winner === a ? b : a };
  };
  let pairs = crossedPairs(ranked, Math.min(s.advance, ranked.length));
  let semiLosers: string[] = [];
  let final: { winner: string; loser: string } | null = null;
  while (pairs.length > 0) {
    const stage = STAGES[pairs.length * 2] ?? `Round of ${pairs.length * 2}`;
    const results = pairs.map(([a, b]) => run(a, b, stage));
    if (pairs.length === 2) semiLosers = results.map((r) => r.loser);
    if (pairs.length === 1) {
      final = results[0] ?? null;
      break;
    }
    const next: [string, string][] = [];
    for (let i = 0; i < results.length; i += 2)
      next.push([
        (results[i] as { winner: string }).winner,
        (results[i + 1] as { winner: string }).winner
      ]);
    pairs = next;
  }
  const places: { team: string; place: number }[] = [];
  if (final) places.push({ team: final.winner, place: 1 }, { team: final.loser, place: 2 });
  const [x, y] = semiLosers;
  if (x !== undefined && y !== undefined) {
    if (s.third_place) {
      const third = run(x, y, 'Third place');
      places.push({ team: third.winner, place: 3 }, { team: third.loser, place: 4 });
    } else places.push({ team: x, place: 3 }, { team: y, place: 3 });
  }
  return { heats, places };
}
