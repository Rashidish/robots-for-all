// The teacher's *Where my class is stuck* panel (nuggets NG-d2, NG-6): the class's figures from
// nuggets_class_stuck (migration 0536) beside each Nugget's title and goals, counts only. A
// Nugget fewer than 10 of the class tried shows only "fewer than 10"; one nobody tried isn't shown.

export interface ClassNugget {
  id: string;
  title: string;
  /** The three goals in words (works, short, every map, or the lab's or quiz's own). */
  goals: [string, string, string];
}

/** One row of nuggets_class_stuck. */
export interface StuckRow {
  nugget_id: string;
  fewer_than_10: boolean;
  tried: number | null;
  finished: number | null;
  median_tries: number | string | null;
  stuck_at: number | null;
}

export type StuckItem =
  | { id: string; title: string; small: true }
  | {
      id: string;
      title: string;
      small: false;
      tried: number;
      finished: number;
      median: string;
      /** The goal most often not reached yet, in words; null when everyone reached every goal. */
      stuckAt: string | null;
    };

/** The panel's rows, in the order of the Nuggets list; unknown Nuggets (since withdrawn) last. */
export function stuckItems(
  nuggets: readonly ClassNugget[],
  rows: readonly StuckRow[]
): StuckItem[] {
  const order = new Map(nuggets.map((n, i) => [n.id, i]));
  const byId = new Map(nuggets.map((n) => [n.id, n]));
  return [...rows]
    .filter((r) => byId.has(r.nugget_id))
    .sort((a, b) => (order.get(a.nugget_id) ?? 0) - (order.get(b.nugget_id) ?? 0))
    .map((r): StuckItem => {
      const n = byId.get(r.nugget_id) as ClassNugget;
      if (r.fewer_than_10 || r.tried === null) return { id: n.id, title: n.title, small: true };
      const goal = r.stuck_at === null ? null : (n.goals[r.stuck_at - 1] ?? null);
      return {
        id: n.id,
        title: n.title,
        small: false,
        tried: r.tried,
        finished: r.finished ?? 0,
        median: String(Math.round(Number(r.median_tries ?? 0) * 10) / 10),
        stuckAt: goal
      };
    });
}

const isGoals = (v: unknown): v is [string, string, string] =>
  Array.isArray(v) && v.length === 3 && v.every((g) => typeof g === 'string');

/** The Nuggets list from /nuggets-class.json; anything odd is left out. */
export function readClassNuggets(raw: unknown): ClassNugget[] {
  const list = (raw as { nuggets?: unknown } | null)?.nuggets;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (n): n is ClassNugget =>
      typeof n === 'object' &&
      n !== null &&
      typeof (n as ClassNugget).id === 'string' &&
      typeof (n as ClassNugget).title === 'string' &&
      isGoals((n as ClassNugget).goals)
  );
}
