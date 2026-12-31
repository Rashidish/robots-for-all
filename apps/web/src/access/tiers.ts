// Access tiers (docs/specs/access-and-profile.md §3.1, AP-1 to AP-5; AP-a1 builds the pages' part).
// Signed out, anyone may try the first few items of each library, by the order the library lists
// them; registering (free) opens everything. Which items are tries is worked out at build time, so
// the phone needs no list and no request: each page past the tries carries the gate, and the gate
// opens when someone is registered on this phone. Nothing about the visitor is kept or sent.
//
// The limit is a back-office setting (AP-5, AP-a3a): `tries` in content/site/settings.json, one
// figure for the platform, built into the site as __RFA_TRY_LIMIT__ (so the phone's scripts read
// it without loading the settings). The server's part (AP-5: the server refuses what is past the
// tries too) comes with AP-a3b (ADR-0032, docs/next.md).

/** The limit when the build gives none (unit tests): the settings' default. */
export const TRY_LIMIT_DEFAULT = 5;

/** How many items of each library a signed-out visitor may try (AP-1; site settings `tries`). */
export const TRY_LIMIT: number =
  typeof __RFA_TRY_LIMIT__ === 'number' ? __RFA_TRY_LIMIT__ : TRY_LIMIT_DEFAULT;

/**
 * The libraries counted for tries so far (AP-1), each in the order its own list shows. A lesson's
 * slides, answer sheet and Try at home pages follow the lesson (AP-a2a). Junior lessons have their
 * own list and a picture-first, spoken gate (AP-a2b1); Junior missions and stories have theirs in
 * the Junior tools (AP-a2b2). Simulator worlds are counted in the editor's World list (AP-a2b3).
 * Lab circuits have no list of their own: a starting circuit opens only on its lesson's or
 * Electronics topic's page, so it follows that page's tries.
 */
export const TRY_LIBRARIES = [
  'lessons',
  'junior-lessons',
  'machines',
  'electronics',
  'recipes',
  'courses',
  'worlds'
] as const;
export type TryLibrary = (typeof TRY_LIBRARIES)[number];

/**
 * Pages that are always open signed out (AP-2): Cyber's Stay safe in full (child protection), the
 * privacy and terms pages, the impact and security pages, help pages, the enrolment pages and the
 * evaluation pass page (AP-10).
 * Path prefixes without the language prefix.
 */
export const ALWAYS_OPEN = [
  '/cyber/',
  '/privacy/',
  '/school-statement/',
  '/impact/',
  '/security/',
  '/help-at-home/',
  '/guides/',
  '/enrol/',
  '/evaluate/',
  '/account/',
  '/me/',
  '/status/',
  '/offline/'
] as const;

/** Is this path always open, signed out (AP-2)? A `/<lang>/` prefix is ignored. */
export function alwaysOpen(path: string): boolean {
  const bare = path.replace(/^\/[a-z]{2,3}(?=\/.)/, '');
  return ALWAYS_OPEN.some((p) => bare === p || bare.startsWith(p));
}

/** The ids a signed-out visitor may try: the first `limit` in the library's listed order. */
export function tryIds(listed: readonly string[], limit: number = TRY_LIMIT): ReadonlySet<string> {
  const n = Number.isInteger(limit) && limit > 0 ? limit : 0;
  return new Set(listed.slice(0, n));
}

/**
 * The Lessons list's order for tries: every lesson but Junior ones (phase 0, in the Junior tab), in
 * the order the lessons load. A lesson's page, slides, answer sheet and Try at home page all use it.
 */
export const lessonTryOrder = (
  lessons: readonly { id: string; data: { phase: number } }[]
): string[] => lessons.filter((l) => l.data.phase !== 0).map((l) => l.id);

/**
 * The Junior lessons' order for tries (AP-a2b1): the Junior tab's Build list for school (Grade
 * R–2), by each lesson's first grade, then in the order the lessons load. A Junior lesson's page,
 * slides and Try at home page use it.
 */
export const juniorLessonTryOrder = (
  lessons: readonly { id: string; data: { phase: number; grades: readonly number[] } }[]
): string[] =>
  lessons
    .filter((l) => l.data.phase === 0)
    .map((l, i) => ({ id: l.id, grade: Math.min(...l.data.grades), i }))
    .sort((a, b) => a.grade - b.grade || a.i - b.i)
    .map((l) => l.id);

/** A lesson's place for tries: Junior lessons in the Junior list, the rest in the Lessons list. */
export const lessonPastTries = (
  lesson: { id: string; data: { phase: number } },
  lessons: readonly { id: string; data: { phase: number; grades: readonly number[] } }[]
): boolean =>
  pastTries(
    lesson.id,
    lesson.data.phase === 0 ? juniorLessonTryOrder(lessons) : lessonTryOrder(lessons)
  );

/**
 * Junior stories that are always open, signed out (AP-2): *Say no, tell a grown-up* is a staying
 * safe story, open in full like Cyber's Stay safe (child protection). AP-a2b2.
 */
export const STORIES_ALWAYS_OPEN: readonly string[] = ['say-no'];

/**
 * Is this Junior story past the tries (AP-a2b2)? The tries are the first `limit` stories of the
 * Stories list (content/junior/stories/order.json), not counting the always-open ones.
 */
export const storyPastTries = (
  id: string,
  listed: readonly string[],
  limit: number = TRY_LIMIT
): boolean =>
  !STORIES_ALWAYS_OPEN.includes(id) &&
  pastTries(
    id,
    listed.filter((s) => !STORIES_ALWAYS_OPEN.includes(s)),
    limit
  );

/**
 * The simulator's worlds in the order the editor's World list shows them (AP-a2b3): each season's
 * courses first, then the other worlds (code/world-link.ts pickerGroups). A world is a try when it
 * is among the first `limit` of that list, however it is opened (picked, or by a lesson).
 */
export const worldTryOrder = (groups: readonly { worlds: readonly { id: string }[] }[]): string[] =>
  groups.flatMap((g) => g.worlds.map((w) => w.id));

/** The worlds past the tries (AP-a2b3), which show Register free to keep going signed out. */
export const worldsPastTries = (
  groups: readonly { worlds: readonly { id: string }[] }[],
  limit: number = TRY_LIMIT
): ReadonlySet<string> => {
  const listed = worldTryOrder(groups);
  return new Set(listed.filter((id) => pastTries(id, listed, limit)));
};

/** Is this item past the tries, so its page carries the gate (AP-4)? */
export const pastTries = (
  id: string,
  listed: readonly string[],
  limit: number = TRY_LIMIT
): boolean => listed.includes(id) && !tryIds(listed, limit).has(id);

export interface RegisteredDeps {
  /** The adult's kept session (account client): their user id, or null. */
  adult: () => string | null;
  /** Learners' kept sessions on this phone (ADR-0013) that have not run out. */
  learners: () => Promise<number>;
}

/**
 * Is someone registered on this phone? An adult's kept session, or any learner who signed in here
 * and whose session has not run out. Read from the phone only, so it works offline; a failure
 * counts as not registered (the gate stays, nothing breaks).
 */
export async function registeredHere(deps: RegisteredDeps): Promise<boolean> {
  try {
    if (deps.adult()) return true;
  } catch {
    // Storage blocked: ask the learners' store.
  }
  try {
    return (await deps.learners()) > 0;
  } catch {
    return false;
  }
}

/**
 * The adult's kept session (account/client.ts keeps it under this key): its user id, or null. Read
 * here without the account client, so pages with the gate stay inside their size budget.
 */
export const ADULT_SESSION_KEY = 'rfa-session';
export function adultKept(storage: Pick<Storage, 'getItem'> | null): string | null {
  try {
    const raw = storage?.getItem(ADULT_SESSION_KEY);
    const s = raw ? (JSON.parse(raw) as { userId?: unknown }) : null;
    return typeof s?.userId === 'string' && s.userId ? s.userId : null;
  } catch {
    return null;
  }
}

/** The owner's preview of the gate on the drafts site (try it before the switch is on). */
export const PREVIEW_FLAG = 'rfa-try-preview';

/** Does the gate run on this page? The switch, or the drafts site with the preview flag set. */
export function gateRuns(
  switchOn: boolean,
  drafts: boolean,
  storage: Pick<Storage, 'getItem'> | null
): boolean {
  if (switchOn) return true;
  if (!drafts) return false;
  try {
    return storage?.getItem(PREVIEW_FLAG) === '1';
  } catch {
    return false;
  }
}
