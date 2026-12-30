// The learner's badge wall (badge wall spec BW-1 to BW-3, BW-10): every badge earned, newest
// first, those earned since the last visit glowing once; up to 6 next badges as outlines with what
// is still to do and the lesson that leads there; every other badge later, in grey (APR-18).
// Works offline from the last sync: the awards and the learner's grade are kept on this phone per
// learner; the rules come from /badges.json and the sheet totals from /sheets.json, both kept by
// the service worker.
import {
  type BadgeRecord,
  type LessonFacts,
  lessonResults,
  type Rule,
  stillToDo
} from '../../../../packages/badges/src/badge';

export interface Award {
  badge_id: string;
  awarded_at: string;
}

export interface WallBadge extends Award {
  /** Earned since the learner last saw the wall: it glows once. */
  fresh: boolean;
}

export interface NextBadge {
  id: string;
  kind: Rule['kind'];
  left: number;
  /** The rule's phase or stage, for its words. */
  phase?: number;
  stage?: number;
  /** The first lesson that would count. */
  lesson: string;
}

/** The most next badges shown (BW-2). */
export const MAX_NEXT = 6;

/** Earned badges, newest first, each marked fresh when earned after `seenAt` (ISO time or null). */
export function wall(awards: readonly Award[], seenAt: string | null): WallBadge[] {
  return [...awards]
    .sort((a, b) => b.awarded_at.localeCompare(a.awarded_at))
    .map((a) => ({ ...a, fresh: seenAt !== null && a.awarded_at > seenAt }));
}

/** Up to MAX_NEXT learner badges not yet earned, nearest first, with the first lesson to open. */
export function nextBadges(
  badges: readonly { id: string; rule: Rule }[],
  earned: ReadonlySet<string>,
  records: readonly BadgeRecord[],
  boxes: Record<string, number>,
  lessons: readonly LessonFacts[]
): NextBadge[] {
  const results = lessonResults(records, boxes);
  const out: NextBadge[] = [];
  for (const b of badges) {
    if (earned.has(b.id)) continue;
    const todo = stillToDo(b.rule, results, lessons);
    const lesson = todo?.lessons[0];
    if (!todo || !lesson) continue;
    out.push({
      id: b.id,
      kind: b.rule.kind,
      left: todo.left,
      ...('phase' in b.rule ? { phase: b.rule.phase } : {}),
      ...('stage' in b.rule ? { stage: b.rule.stage } : {}),
      lesson
    });
  }
  return out.sort((a, b) => a.left - b.left || a.id.localeCompare(b.id)).slice(0, MAX_NEXT);
}

/** The later badges shown before *See all* (all pages revamp APR-18). */
export const LATER_SHOWN = 12;

/** A badge not yet earned and not among the next ones: grey, with a line on how to earn it. */
export interface LaterBadge {
  id: string;
  kind: Rule['kind'];
  /** Lessons still to finish, when lessons lead there; otherwise the badge's own words say how. */
  left: number | null;
  phase?: number;
  stage?: number;
}

/**
 * Every learner badge not yet earned and not in `next` (APR-18), in the badges' own order. Each
 * carries what is still to do when lessons lead there (the same count as the next badges).
 */
export function laterBadges(
  badges: readonly { id: string; rule: Rule }[],
  earned: ReadonlySet<string>,
  next: readonly Pick<NextBadge, 'id'>[],
  records: readonly BadgeRecord[],
  boxes: Record<string, number>,
  lessons: readonly LessonFacts[]
): LaterBadge[] {
  const results = lessonResults(records, boxes);
  const skip = new Set([...earned, ...next.map((n) => n.id)]);
  return badges
    .filter((b) => !skip.has(b.id))
    .map((b) => ({
      id: b.id,
      kind: b.rule.kind,
      left: stillToDo(b.rule, results, lessons)?.left ?? null,
      ...('phase' in b.rule ? { phase: b.rule.phase } : {}),
      ...('stage' in b.rule ? { stage: b.rule.stage } : {})
    }));
}

/** The awards to show: those just fetched, else the copy kept on this phone (BW-10). */
export const shownAwards = (fetched: readonly Award[], copy: Pick<WallCopy, 'awards'>) =>
  fetched.length > 0 ? fetched : copy.awards;

/** The words key for what is still to do, by rule kind. */
export const todoKey = (kind: Rule['kind']) => `badge_wall_todo_${kind}`;

/** Grades R–2 (R is 0) see the Junior wall: pictures only, names spoken (BW-3). */
export const isJunior = (grade: number | null) => grade !== null && grade <= 2;

/** What the phone keeps for one learner so the wall opens offline. */
export interface WallCopy {
  awards: Award[];
  grade: number | null;
  records: BadgeRecord[];
  /** When the learner last saw the wall (ISO time). */
  seenAt: string | null;
}

const key = (learnerId: string) => `rfa-badge-wall-${learnerId}`;

export function readCopy(storage: Pick<Storage, 'getItem'> | null, learnerId: string): WallCopy {
  const empty: WallCopy = { awards: [], grade: null, records: [], seenAt: null };
  try {
    const raw = storage?.getItem(key(learnerId));
    if (!raw) return empty;
    const v = JSON.parse(raw) as Partial<WallCopy>;
    return {
      awards: Array.isArray(v.awards) ? v.awards : [],
      grade: typeof v.grade === 'number' ? v.grade : null,
      records: Array.isArray(v.records) ? v.records : [],
      seenAt: typeof v.seenAt === 'string' ? v.seenAt : null
    };
  } catch {
    return empty;
  }
}

export function saveCopy(
  storage: Pick<Storage, 'setItem'> | null,
  learnerId: string,
  copy: WallCopy
) {
  try {
    storage?.setItem(key(learnerId), JSON.stringify(copy));
  } catch {
    // Storage full or blocked: the wall needs a connection next time.
  }
}
