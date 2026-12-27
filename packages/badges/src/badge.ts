// Badges (M5 spec §4.4): content/badges/<id>.json with artwork <id>.svg (no words), reviewed like
// other content. Names and descriptions are interface words, badge_<id>_name and
// badge_<id>_about, so they are translated and flagged like everything else. A badge is earned
// from a learner's recorded answer sheets by its rule; "Not yet" never counts (owner decision).

export type Rule =
  /** Any `count` lessons done: every box ticked, every "I can" Yes, built and working. */
  | { kind: 'lessons_done'; count: number }
  /** Any `count` lessons with every "I can" answered Yes. */
  | { kind: 'all_ican'; count: number }
  /** `count` lessons of one phase done. */
  | { kind: 'phase_done'; phase: 1 | 2 | 3; count: number }
  /** Every published lesson of one mechanism done. */
  | { kind: 'mechanism_done'; mechanism: string }
  /** Every one of these lessons done, of those on the site (cyber CY-13: a book's activities). */
  | { kind: 'lessons_all'; lessons: string[] }
  /** Every published Python pathway lesson of one stage done (python-pathway PY-7). */
  | { kind: 'python_stage'; stage: 1 | 2 | 3 | 4 }
  /** Every published Python pathway lesson done: the *Python with micro:bit* certificate. */
  | { kind: 'python_track' }
  /** `count` Try it challenges solved (machines spec TI-14), in one Machines topic or in all. */
  | { kind: 'challenges_solved'; count: number; topic?: string }
  /** `count` lessons of one Learn your way level done (learn your way LW-9): lessons in a path at
   * that level count, so finishing a path counts towards its level's badge (LW-15). */
  | { kind: 'level_done'; level: BadgeLevel; count: number }
  /** Every level of one coding adventure chapter working (nuggets NG-10). Earned on the phone from
   * the chapter's stars, which stay on the device for now (NG-2): the certificate service never
   * awards it until Nugget results reach the server (NG-d, NG-e). */
  | { kind: 'chapter_done'; chapter: string }
  /** A parent badge (parent engagement PE-18): earned in the database (migration 0067), on
   * trust, never from a learner's records. */
  | { kind: 'parent' }
  /** A maker badge (project library PL-8): earned in the database from the community project
   * library (migration 0152), by learners and adults alike, never from a learner's records. */
  | { kind: 'maker' };

/** The Learn your way levels (apps/web/src/lessons/levels.ts LEVELS; a test keeps them the same). */
export const BADGE_LEVELS = ['explorer', 'builder', 'maker', 'innovator', 'entrepreneur'] as const;
export type BadgeLevel = (typeof BADGE_LEVELS)[number];

/** The parent badges the database awards (migrations 0067, 0216); a parent badge file must be one. */
export const PARENT_BADGES = [
  'curious-parent',
  'home-builder',
  'showcase-supporter',
  'steady-supporter',
  'family-lookout'
] as const;

/** The maker badges the database awards (migrations 0152, 0153); a maker badge file must be one. */
export const MAKER_BADGES = [
  'featured-maker',
  'level-tinkerer',
  'level-builder',
  'level-maker',
  'level-engineer',
  'level-inventor',
  'title-trailblazer',
  'title-pioneer',
  'title-visionary',
  'title-legend'
] as const;

export interface Badge {
  id: string;
  /** Who earns it: learners (the default), parents, or makers in the project library. */
  audience?: 'learner' | 'parent' | 'maker';
  rule: Rule;
  status: 'draft' | 'in_review' | 'published';
  ai_generated: boolean;
  reviewed_by: string | null;
}

export interface BadgeProblem {
  path: string;
  message: string;
}

/** What the rules need to know about the published lessons. */
export interface LessonFacts {
  id: string;
  phase: number;
  mechanism: string;
  /** Python pathway lessons only: their stage, 1 Read to 4 Build. */
  stage?: number;
  /** Its Learn your way level (LW-7), worked out at build. */
  level?: string;
}

/** A Try it challenge on the site and the Machines topic it belongs to (TI-14). */
export interface ChallengeFacts {
  id: string;
  topic: string;
}

/** One learner's result for one lesson (from their newest record that isn't revoked). */
export interface LessonResult {
  lesson: string;
  done: boolean;
  allYes: boolean;
}

// Letters only: the id is also part of the badge's words keys, which can't hold digits.
const ID_RE = /^[a-z]+(-[a-z]+)*$/;
const KEYS = ['id', 'audience', 'rule', 'status', 'ai_generated', 'reviewed_by'];

/** Every problem with a badge file, given the published lessons. */
export function checkBadge(
  spec: unknown,
  lessons: readonly LessonFacts[],
  challenges: readonly ChallengeFacts[] = [],
  chapters: readonly string[] = []
): BadgeProblem[] {
  const out: BadgeProblem[] = [];
  const err = (path: string, message: string) => out.push({ path, message });
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) {
    err('$', 'must be an object');
    return out;
  }
  const b = spec as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!KEYS.includes(k)) err(`$.${k}`, 'is not a badge field');
  if (typeof b['id'] !== 'string' || !ID_RE.test(b['id']))
    err('$.id', 'must be lower-case-with-dashes');
  if (!['draft', 'in_review', 'published'].includes(String(b['status']))) {
    err('$.status', 'must be draft, in_review or published');
  }
  if (typeof b['ai_generated'] !== 'boolean') err('$.ai_generated', 'must be true or false');
  const reviewed = b['reviewed_by'];
  if (reviewed !== null && typeof reviewed !== 'string')
    err('$.reviewed_by', 'must be a name or null');
  if (b['status'] === 'published' && !reviewed) err('$.reviewed_by', 'is required to publish');
  const audience = b['audience'] ?? 'learner';
  if (audience !== 'learner' && audience !== 'parent' && audience !== 'maker') {
    err('$.audience', 'must be learner, parent or maker');
  }
  const r = b['rule'] as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') {
    err('$.rule', 'must be an object');
    return out;
  }
  if ((audience === 'parent') !== (r['kind'] === 'parent')) {
    err('$.rule.kind', 'parent badges, and only they, have the rule kind parent');
    return out;
  }
  if (audience === 'parent') {
    if (!(PARENT_BADGES as readonly unknown[]).includes(b['id'])) {
      err('$.id', `a parent badge must be one of ${PARENT_BADGES.join(', ')}`);
    }
    if (Object.keys(r).length !== 1) err('$.rule', 'a parent rule has only its kind');
    return out;
  }
  if ((audience === 'maker') !== (r['kind'] === 'maker')) {
    err('$.rule.kind', 'maker badges, and only they, have the rule kind maker');
    return out;
  }
  if (audience === 'maker') {
    if (!(MAKER_BADGES as readonly unknown[]).includes(b['id'])) {
      err('$.id', `a maker badge must be one of ${MAKER_BADGES.join(', ')}`);
    }
    if (Object.keys(r).length !== 1) err('$.rule', 'a maker rule has only its kind');
    return out;
  }
  const count = r['count'];
  const goodCount =
    typeof count === 'number' && Number.isInteger(count) && count >= 1 && count <= 50;
  switch (r['kind']) {
    case 'lessons_done':
    case 'all_ican':
      if (!goodCount) err('$.rule.count', 'must be a whole number from 1 to 50');
      break;
    case 'phase_done': {
      const phase = r['phase'];
      if (phase !== 1 && phase !== 2 && phase !== 3) err('$.rule.phase', 'must be 1, 2 or 3');
      if (!goodCount) err('$.rule.count', 'must be a whole number from 1 to 50');
      else if (lessons.filter((l) => l.phase === phase).length < (count as number)) {
        err('$.rule.count', `is more than the ${String(phase)} phase's published lessons`);
      }
      break;
    }
    case 'level_done': {
      const level = r['level'];
      for (const k of Object.keys(r)) {
        if (!['kind', 'level', 'count'].includes(k)) err(`$.rule.${k}`, 'is not a rule field');
      }
      if (!(BADGE_LEVELS as readonly unknown[]).includes(level)) {
        err('$.rule.level', `must be one of ${BADGE_LEVELS.join(', ')}`);
      } else if (!goodCount) err('$.rule.count', 'must be a whole number from 1 to 50');
      else if (lessons.filter((l) => l.level === level).length < (count as number)) {
        err('$.rule.count', `is more than the ${String(level)} level's published lessons`);
      }
      break;
    }
    case 'mechanism_done':
      if (!lessons.some((l) => l.mechanism === r['mechanism'])) {
        err('$.rule.mechanism', 'no published lesson has this mechanism');
      }
      break;
    case 'lessons_all': {
      for (const k of Object.keys(r)) {
        if (!['kind', 'lessons'].includes(k)) err(`$.rule.${k}`, 'is not a rule field');
      }
      const list = r['lessons'];
      if (
        !Array.isArray(list) ||
        list.length < 1 ||
        list.length > 20 ||
        new Set(list).size !== list.length
      ) {
        err('$.rule.lessons', 'must be 1 to 20 different lesson ids');
        break;
      }
      const ids = new Set(lessons.map((l) => l.id));
      list.forEach((id, i) => {
        if (typeof id !== 'string' || !ids.has(id)) {
          err(`$.rule.lessons[${String(i)}]`, 'is not a lesson on the site');
        }
      });
      break;
    }
    case 'python_stage': {
      const stage = r['stage'];
      if (stage !== 1 && stage !== 2 && stage !== 3 && stage !== 4) {
        err('$.rule.stage', 'must be 1, 2, 3 or 4');
      } else if (!lessons.some((l) => l.stage === stage)) {
        err('$.rule.stage', 'no published Python lesson has this stage');
      }
      break;
    }
    case 'python_track':
      if (Object.keys(r).length !== 1) err('$.rule', 'a python_track rule has only its kind');
      if (!lessons.some((l) => l.stage !== undefined)) {
        err('$.rule.kind', 'no published Python lesson');
      }
      break;
    case 'challenges_solved': {
      const topic = r['topic'];
      for (const k of Object.keys(r)) {
        if (!['kind', 'count', 'topic'].includes(k)) err(`$.rule.${k}`, 'is not a rule field');
      }
      if (topic !== undefined && (typeof topic !== 'string' || !ID_RE.test(topic))) {
        err('$.rule.topic', 'must be a Machines topic id');
      }
      const pool = challenges.filter((c) => topic === undefined || c.topic === topic);
      if (!goodCount) err('$.rule.count', 'must be a whole number from 1 to 50');
      else if (pool.length < (count as number)) {
        err(
          '$.rule.count',
          topic === undefined
            ? 'is more than the challenges on the site'
            : "is more than this topic's challenges on the site"
        );
      }
      break;
    }
    case 'chapter_done':
      for (const k of Object.keys(r)) {
        if (!['kind', 'chapter'].includes(k)) err(`$.rule.${k}`, 'is not a rule field');
      }
      if (typeof r['chapter'] !== 'string' || !chapters.includes(r['chapter'])) {
        err('$.rule.chapter', 'is not a coding adventure chapter on the site');
      }
      break;
    default:
      err(
        '$.rule.kind',
        'must be lessons_done, all_ican, phase_done, level_done, mechanism_done, lessons_all, python_stage, python_track, challenges_solved or chapter_done'
      );
  }
  return out;
}

/** Who earns a badge. */
export const audienceOf = (b: Pick<Badge, 'audience'>) => b.audience ?? 'learner';

/** True when the results earn the badge (never for a parent or maker badge: the database awards
 * those). `solved` are the challenge ids the learner has solved, counted only when the challenge
 * is among `challenges` (on the site). */
export function earns(
  rule: Rule,
  results: readonly LessonResult[],
  lessons: readonly LessonFacts[],
  challenges: readonly ChallengeFacts[] = [],
  solved: readonly string[] = []
): boolean {
  const facts = new Map(lessons.map((l) => [l.id, l]));
  const done = results.filter((r) => r.done && facts.has(r.lesson));
  switch (rule.kind) {
    case 'lessons_done':
      return done.length >= rule.count;
    case 'all_ican':
      return results.filter((r) => r.allYes && facts.has(r.lesson)).length >= rule.count;
    case 'phase_done':
      return done.filter((r) => facts.get(r.lesson)?.phase === rule.phase).length >= rule.count;
    case 'level_done':
      return done.filter((r) => facts.get(r.lesson)?.level === rule.level).length >= rule.count;
    case 'parent':
    case 'maker':
    case 'chapter_done':
      return false;
    case 'challenges_solved': {
      const have = new Set(solved);
      return (
        challenges.filter(
          (c) => have.has(c.id) && (rule.topic === undefined || c.topic === rule.topic)
        ).length >= rule.count
      );
    }
    case 'mechanism_done':
    case 'lessons_all':
    case 'python_stage':
    case 'python_track': {
      const need = lessons
        .filter((l) =>
          rule.kind === 'mechanism_done'
            ? l.mechanism === rule.mechanism
            : rule.kind === 'lessons_all'
              ? rule.lessons.includes(l.id)
              : rule.kind === 'python_stage'
                ? l.stage === rule.stage
                : l.stage !== undefined
        )
        .map((l) => l.id);
      const have = new Set(done.map((r) => r.lesson));
      return need.length > 0 && need.every((id) => have.has(id));
    }
  }
}

/** A learner's answer sheet record, as the rules read it. */
export interface BadgeRecord {
  lesson_id: string;
  sheet_code: string;
  steps_done: number;
  i_can: boolean[];
  built_working: boolean;
  recorded_at: string;
}

/** Each lesson's result from its newest counting record, given each sheet's number of boxes.
 * Shared by the certificate service (awarding) and the learner's badge wall (what's left). */
export function lessonResults(
  records: readonly BadgeRecord[],
  boxes: Record<string, number>
): LessonResult[] {
  const newest = new Map<string, BadgeRecord>();
  for (const r of [...records].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))) {
    if (!newest.has(r.lesson_id)) newest.set(r.lesson_id, r);
  }
  return [...newest.values()].map((r) => {
    const allYes = r.i_can.length > 0 && r.i_can.every(Boolean);
    const total = boxes[r.sheet_code];
    return {
      lesson: r.lesson_id,
      allYes,
      done: allYes && r.built_working && total !== undefined && r.steps_done >= total
    };
  });
}

/** What is still to do for a learner's badge (badge wall BW-2): how many lessons are left, and the
 * lessons that would count, in lesson order. Null for parent, maker and challenge badges (not from
 * lessons),
 * and when nothing is left or no lesson can count. */
export function stillToDo(
  rule: Rule,
  results: readonly LessonResult[],
  lessons: readonly LessonFacts[]
): { left: number; lessons: string[] } | null {
  const done = new Set(results.filter((r) => r.done).map((r) => r.lesson));
  const yes = new Set(results.filter((r) => r.allYes).map((r) => r.lesson));
  const pick = (
    fits: (l: LessonFacts) => boolean,
    counted: Set<string>,
    count: number | null
  ): { left: number; lessons: string[] } | null => {
    const pool = lessons.filter(fits);
    const have = pool.filter((l) => counted.has(l.id)).length;
    const open = pool.filter((l) => !counted.has(l.id)).map((l) => l.id);
    const left = (count ?? pool.length) - have;
    return left > 0 && open.length > 0 ? { left, lessons: open } : null;
  };
  switch (rule.kind) {
    case 'lessons_done':
      return pick(() => true, done, rule.count);
    case 'all_ican':
      return pick(() => true, yes, rule.count);
    case 'phase_done':
      return pick((l) => l.phase === rule.phase, done, rule.count);
    case 'level_done':
      return pick((l) => l.level === rule.level, done, rule.count);
    case 'mechanism_done':
      return pick((l) => l.mechanism === rule.mechanism, done, null);
    case 'lessons_all':
      return pick((l) => rule.lessons.includes(l.id), done, null);
    case 'python_stage':
      return pick((l) => l.stage === rule.stage, done, null);
    case 'python_track':
      return pick((l) => l.stage !== undefined, done, null);
    case 'parent':
    case 'maker':
    case 'challenges_solved':
    case 'chapter_done':
      // Challenges are solved in Try it and chapters in the adventure, not lessons: no lesson
      // leads there.
      return null;
  }
}
