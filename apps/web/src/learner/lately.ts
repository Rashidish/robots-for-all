// "What I did lately" on My page (all pages revamp APR-18, APR-d2): the learner's last 10 things,
// newest first, each with its date. Only records the phone already keeps for this learner: badges
// earned, lessons finished with a recording sheet saved (sent or still waiting), Nuggets done
// (their first goal reached) and school work handed in. Nothing new is collected and no other
// learner is ever shown; it works offline from those copies.
import {
  type BadgeRecord,
  lessonResults,
  type LessonResult
} from '../../../../packages/badges/src/badge';

export const LATELY_MAX = 10;

export type LatelyItem =
  | { kind: 'badge'; id: string; at: string }
  | { kind: 'lesson'; id: string; code: string; at: string }
  | { kind: 'nugget'; id: string; at: string }
  | { kind: 'hand_in'; id: string; title: string; at: string };

export interface LatelyInput {
  awards: readonly { badge_id: string; awarded_at: string }[];
  /** The learner's recording sheets: the copy kept for the badge wall and those still waiting. */
  records: readonly BadgeRecord[];
  /** Each sheet's number of boxes (/sheets.json), so "finished" means what the badges count. */
  boxes: Record<string, number>;
  /** Nuggets this learner got working on this phone, with when their stars last went up. */
  nuggets: readonly { id: string; at: string }[];
  /** School tasks handed in (the copy My page keeps for the hand-in screen). */
  handIns: readonly { id: string; title: string; at: string }[];
}

const valid = (iso: string) => !isNaN(Date.parse(iso));

/** The last LATELY_MAX things, newest first. */
export function lately(input: LatelyInput): LatelyItem[] {
  // A lesson counts once, at its newest record, when that record finishes it (as badges count).
  const newest = new Map<string, BadgeRecord>();
  for (const r of [...input.records].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)))
    if (!newest.has(r.lesson_id)) newest.set(r.lesson_id, r);
  const done = new Map<string, LessonResult>(
    lessonResults([...newest.values()], input.boxes).map((r) => [r.lesson, r])
  );
  const items: LatelyItem[] = [
    ...input.awards.map((a) => ({ kind: 'badge' as const, id: a.badge_id, at: a.awarded_at })),
    ...[...newest.values()]
      .filter((r) => done.get(r.lesson_id)?.done)
      .map((r) => ({
        kind: 'lesson' as const,
        id: r.lesson_id,
        code: r.sheet_code,
        at: r.recorded_at
      })),
    ...input.nuggets.map((n) => ({ kind: 'nugget' as const, id: n.id, at: n.at })),
    ...input.handIns.map((h) => ({
      kind: 'hand_in' as const,
      id: h.id,
      title: h.title,
      at: h.at
    }))
  ];
  return items
    .filter((i) => valid(i.at))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, LATELY_MAX);
}

/** Records waiting in the outbox and the kept copy, each sheet record once. */
export function mergeRecords(
  kept: readonly BadgeRecord[],
  waiting: readonly BadgeRecord[]
): BadgeRecord[] {
  const seen = new Set(kept.map((r) => `${r.lesson_id} ${r.recorded_at}`));
  return [...kept, ...waiting.filter((r) => !seen.has(`${r.lesson_id} ${r.recorded_at}`))];
}
