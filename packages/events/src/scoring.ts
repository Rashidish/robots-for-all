// Scoring for outside rulebooks (event builder EV-17, EV-18, EV-23): the mission score sheet's
// total from a referee's counts, the field set-up draw, and what the round timer shows. Pure
// functions, used by the dry run, the referee's phone, the printed sheets and the database checks'
// tests, so a total can always be recomputed from the counts and audited.
import type { Sheet } from './blocks';
import { random } from './random';

export interface SheetSettings {
  sheets: Sheet[];
}

/** The sheet a team plays: its category's, or the one for all. */
export const sheetFor = (s: SheetSettings, category: string | null): Sheet | undefined =>
  s.sheets.find((x) => x.category === category) ?? s.sheets.find((x) => x.category === 'all');

/**
 * Problems between the sheets and the template's categories: a sheet per category (unless one is
 * for all), and no sheet for a category the event doesn't have.
 */
export function sheetProblems(s: SheetSettings, categories: string[] | null): string[] {
  const out: string[] = [];
  const own: string[] = s.sheets.map((x) => x.category).filter((c) => c !== 'all');
  if (own.length === 0) return out;
  if (!categories) return ['mission_sheet: sheets per category need the categories block'];
  for (const c of categories)
    if (!own.includes(c)) out.push(`mission_sheet: no sheet for the ${c} category`);
  for (const c of own)
    if (!categories.includes(c)) out.push(`mission_sheet: ${c} is not one of the categories`);
  return out;
}

export interface ScoreLine {
  id: string;
  kind: 'item' | 'bonus' | 'penalty';
  /** What counted (capped at the sheet's maximum); 1 or 0 for a bonus. */
  count: number;
  /** Points for the line (negative for a penalty). */
  points: number;
}

export interface Score {
  lines: ScoreLine[];
  total: number;
  /** Counts that can't be right (negative, not whole, or over the maximum). */
  problems: string[];
}

/** A round's total from the referee's counts (items and penalties by id). */
export function scoreSheet(sheet: Sheet, counts: Record<string, number>): Score {
  const problems: string[] = [];
  const known = new Set([...sheet.items, ...sheet.penalties].map((x) => x.id));
  for (const k of Object.keys(counts)) if (!known.has(k)) problems.push(`${k}: not on the sheet`);
  const counted = (id: string, max: number | undefined) => {
    const raw = counts[id] ?? 0;
    if (!Number.isInteger(raw) || raw < 0) {
      problems.push(`${id}: a count is a whole number from 0`);
      return 0;
    }
    if (max !== undefined && raw > max) {
      problems.push(`${id}: at most ${max}`);
      return max;
    }
    return raw;
  };
  const lines: ScoreLine[] = [];
  const itemCount = new Map<string, number>();
  for (const i of sheet.items) {
    const n = counted(i.id, i.max);
    itemCount.set(i.id, n);
    lines.push({ id: i.id, kind: 'item', count: n, points: n * i.points });
  }
  for (const b of sheet.bonuses) {
    const met = b.all_of.every((c) => (itemCount.get(c.item) ?? 0) >= c.at_least);
    lines.push({ id: b.id, kind: 'bonus', count: met ? 1 : 0, points: met ? b.points : 0 });
  }
  for (const p of sheet.penalties) {
    const n = counted(p.id, p.max);
    lines.push({ id: p.id, kind: 'penalty', count: n, points: -n * p.points });
  }
  const sum = lines.reduce((s, l) => s + l.points, 0);
  return { lines, total: sheet.floor_zero ? Math.max(0, sum) : sum, problems };
}

/** The most a round can score on a sheet (every item at its maximum and every bonus). */
export function sheetMaximum(sheet: Sheet): number | null {
  if (sheet.items.some((i) => i.max === undefined)) return null;
  return (
    sheet.items.reduce((s, i) => s + i.points * (i.max ?? 0), 0) +
    sheet.bonuses.reduce((s, b) => s + b.points, 0)
  );
}

export interface FieldDrawSettings {
  positions: number;
  pieces: { id: string; count: number }[];
  when: 'each_round' | 'once';
  mirrored: boolean;
  /** Version 2: the categories drawn for; empty or absent, every team (EV-23). */
  categories?: string[];
}

/**
 * The draw a team's field gets: the event's draw when it covers the team's category, otherwise
 * null (the rulebook's fixed layout). A team without a category gets the draw only when it covers
 * every team.
 */
export function drawFor<T extends FieldDrawSettings>(
  s: T | null | undefined,
  category: string | null
): T | null {
  if (!s) return null;
  const only = s.categories ?? [];
  return only.length === 0 || (category !== null && only.includes(category)) ? s : null;
}

export interface Placement {
  piece: string;
  position: number;
}

/**
 * The field set-up for a round: each piece at a different numbered position (1 to positions),
 * drawn from the event's seed. Mirrored halves get the same set-up; otherwise each half its own.
 * The same seed and round always give the same draw, so it can be shown again and audited.
 */
export function drawField(
  s: FieldDrawSettings,
  seed: number,
  round: number
): { a: Placement[]; b: Placement[] } {
  const r = s.when === 'once' ? 1 : round;
  const one = (half: number): Placement[] => {
    const rnd = random(seed * 1000 + r * 2 + half);
    const spots = Array.from({ length: s.positions }, (_, i) => i + 1);
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [spots[i], spots[j]] = [spots[j] as number, spots[i] as number];
    }
    const out: Placement[] = [];
    for (const p of s.pieces)
      for (let k = 0; k < p.count; k++) out.push({ piece: p.id, position: spots[out.length] ?? 0 });
    return out.sort((x, y) => x.position - y.position);
  };
  const a = one(0);
  return { a, b: s.mirrored ? a.map((x) => ({ ...x })) : one(1) };
}

export interface TimerSettings {
  seconds: number;
  direction: 'down' | 'up';
}

/** What the round timer shows after so many milliseconds: whole seconds, and whether it's over. */
export function timerShows(
  s: TimerSettings,
  elapsedMs: number
): { seconds: number; over: boolean } {
  const gone = Math.max(0, Math.floor(elapsedMs / 1000));
  const over = gone >= s.seconds;
  return {
    seconds: s.direction === 'down' ? Math.max(0, s.seconds - gone) : Math.min(gone, s.seconds),
    over
  };
}

/** "m:ss" for a timer. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The medal band a final mark reaches (EV-87): the highest band whose lowest percentage the mark
 * reaches, or null. `max` is the most the mark can be; the database works out the same.
 */
export function medalBandFor(
  bands: readonly { kind: string; min: number }[],
  mark: number,
  max: number
): string | null {
  if (!(max > 0) || !Number.isFinite(mark)) return null;
  const percent = (mark * 100) / max;
  const reached = bands.filter((b) => percent >= b.min).sort((a, b) => b.min - a.min);
  return reached[0]?.kind ?? null;
}

/**
 * A project's weighted average as a percentage, one decimal (EV-88): over the criteria, the
 * judges' average as a share of the criterion's points, times its weight, over all the weights.
 * A criterion nobody scored counts as 0; a weight left out is the criterion's points. Null when
 * no judge has scored. The database works out the same.
 */
export function weightedPercent(
  criteria: readonly { id: string; max_points: number; weight?: number | null }[],
  averages: Readonly<Record<string, number>>
): number | null {
  if (Object.keys(averages).length === 0) return null;
  const total = criteria.reduce((sum, c) => sum + (c.weight ?? c.max_points), 0);
  if (!(total > 0)) return null;
  const got = criteria.reduce(
    (sum, c) => sum + ((averages[c.id] ?? 0) / c.max_points) * (c.weight ?? c.max_points),
    0
  );
  return Math.round((1000 * got) / total) / 10;
}

/** The final mark (EV-88): the chief judge's moderated mark where there is one, else the average. */
export const finalPercent = (average: number | null, moderated: number | null): number | null =>
  moderated ?? average;
