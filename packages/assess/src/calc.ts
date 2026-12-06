// The calculation engine (docs/specs/assessment.md §5.5, FR-C1–C3; ASM-5a): the same code on the
// teacher's phone (the offline markbook) and on the server. It turns marked tasks into a task %,
// term and year marks per the pack's scheme, with re-weighting and rounding, and the 7-point
// code. Words (the code's description) are translation keys, never typed here.
//
// Rules, as built (to confirm with the pilot district at P1 with the packs):
// - A task is a mark out of its total, a rubric (levels 1–4 per criterion: the sum of the levels
//   chosen out of 4 per criterion) or a checklist (criteria seen out of all criteria).
// - A slot is marked, excused (non-submission with a valid reason: left out and re-weighted,
//   FR-M3), missing (no valid reason: counts 0 and is flagged), or not yet marked (left out of
//   a mark "to date" and listed as pending).
// - Re-weighting happens among siblings in the pack's year-mark tree: an excused SBA task leaves
//   the SBA share as it is (60 % stays 60 %), and an excused examination leaves the year mark
//   from SBA alone (exam illness → mark from SBA).
// - A term mark uses the year-mark tree with only that term's slots.
// - Percentages round half up to a whole number before the code is looked up (29.5 → 30 → 2).
// - A missing SBA task (no valid reason) makes the learner not yet eligible for the examination,
//   until the pack says otherwise.
import type { Pack, Scheme } from './pack';
import { slotShares, type Part } from './shares';

export type TaskScore =
  | { kind: 'marks'; mark: number; total: number }
  /** The level chosen per criterion, 1 to 4. */
  | { kind: 'rubric'; levels: readonly number[] }
  /** Seen or not yet per criterion. */
  | { kind: 'checklist'; seen: readonly boolean[] };

export type SlotResult =
  { status: 'marked'; percent: number } | { status: 'excused' } | { status: 'missing' };

/** A task's percentage (not rounded). Throws on a score that can't be right. */
export function taskPercent(s: TaskScore): number {
  if (s.kind === 'marks') {
    if (!(s.total > 0) || s.mark < 0 || s.mark > s.total || !Number.isFinite(s.mark))
      throw new Error('a mark is between 0 and the total');
    return (100 * s.mark) / s.total;
  }
  if (s.kind === 'rubric') {
    if (s.levels.length === 0 || s.levels.some((l) => !Number.isInteger(l) || l < 1 || l > 4))
      throw new Error('a rubric level is 1 to 4 for every criterion');
    return (100 * s.levels.reduce((a, b) => a + b, 0)) / (4 * s.levels.length);
  }
  if (s.seen.length === 0) throw new Error('a checklist has criteria');
  return (100 * s.seen.filter(Boolean).length) / s.seen.length;
}

/** Rounds half up to a whole percentage (ignoring floating-point dust: 29.4999999999 is 29.5). */
export function roundPercent(n: number): number {
  const clean = Math.round(n * 1e6) / 1e6;
  return Math.min(100, Math.max(0, Math.floor(clean + 0.5)));
}

/** The code (1–7) for a percentage, from the pack's reporting scale. */
export function levelOf(pack: Pick<Pack, 'reporting'>, percent: number): number {
  const p = roundPercent(percent);
  const found = pack.reporting?.levels.find((l) => p >= l.min && p <= l.max);
  if (!found) throw new Error('this pack has no reporting scale');
  return found.level;
}

/** The translation key of a code's description (FR-C2), e.g. "Adequate achievement". */
const LEVEL_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'] as const;
export const levelKey = (level: number) => `assess_level_${LEVEL_WORDS[level - 1] ?? 'one'}`;

export interface Mark {
  /** Null when nothing counts yet. */
  percent: number | null;
  rounded: number | null;
  level: number | null;
  /** Slots not marked yet (left out of a mark to date). */
  pending: string[];
  excused: string[];
  /** Missing without a valid reason: counted as 0. */
  missing: string[];
  /** Every slot that counts is marked, excused or missing. */
  complete: boolean;
}

/** Weighted mean over a part tree; dropped parts give their weight to their siblings. */
function combine(
  parts: readonly Part[],
  results: ReadonlyMap<string, SlotResult>,
  only: ReadonlySet<string> | null
): number | null {
  let sum = 0;
  let weight = 0;
  for (const p of parts) {
    let value: number | null;
    if (p.slot !== undefined) {
      if (only && !only.has(p.slot)) continue;
      const r = results.get(p.slot);
      value =
        r === undefined || r.status === 'excused' ? null : r.status === 'missing' ? 0 : r.percent;
    } else value = combine(p.parts ?? [], results, only);
    if (value === null) continue;
    sum += p.weight * value;
    weight += p.weight;
  }
  return weight === 0 ? null : sum / weight;
}

function markFrom(
  pack: Pick<Pack, 'reporting'>,
  scheme: Pick<Scheme, 'year_mark'>,
  slots: readonly string[],
  results: ReadonlyMap<string, SlotResult>,
  only: ReadonlySet<string> | null
): Mark {
  const percent = combine(scheme.year_mark, results, only);
  const pending = slots.filter((s) => !results.has(s));
  const rounded = percent === null ? null : roundPercent(percent);
  return {
    percent,
    rounded,
    level: rounded === null ? null : levelOf(pack, rounded),
    pending,
    excused: slots.filter((s) => results.get(s)?.status === 'excused'),
    missing: slots.filter((s) => results.get(s)?.status === 'missing'),
    complete: pending.length === 0
  };
}

/** The year (promotion) mark from every slot (FR-C1). */
export function yearMark(
  pack: Pick<Pack, 'reporting'>,
  scheme: Pick<Scheme, 'year_mark'>,
  results: ReadonlyMap<string, SlotResult>
): Mark {
  return markFrom(pack, scheme, [...slotShares(scheme).keys()], results, null);
}

/** A term mark: the year-mark weights with only that term's slots (FR-C1). */
export function termMark(
  pack: Pick<Pack, 'reporting'>,
  scheme: Pick<Scheme, 'year_mark' | 'terms'>,
  term: number,
  results: ReadonlyMap<string, SlotResult>
): Mark {
  const slots = (scheme.terms.find((t) => t.term === term)?.slots ?? []).map((s) => s.id);
  return markFrom(pack, scheme, slots, results, new Set(slots));
}

/** Not yet eligible for the examination: an SBA task missing without a valid reason (FR-M3). */
export function examEligible(
  scheme: Pick<Scheme, 'terms'>,
  results: ReadonlyMap<string, SlotResult>
): boolean {
  return !scheme.terms
    .flatMap((t) => t.slots)
    .some((s) => s.type !== 'examination' && results.get(s.id)?.status === 'missing');
}
