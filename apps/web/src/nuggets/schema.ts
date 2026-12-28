// Nuggets (docs/specs/nuggets.md NG-1 to NG-5): short challenges with one goal and an automatic
// check, in content/nuggets/<id>/nugget.json (facts only: the tool, the world and other maps, the
// checks, the block budget for the short star, the grade band, CAPS codes and review). The words
// (title, goal and Bona's fixed tip) are i18n keys nugget_<id>_title, _goal and _tip, so they
// translate like the rest of the site. Pure checks: the build and the tests use the same ones.
import { z } from 'astro/zod';

/** Letters only, joined by "-": a Nugget's words are keys like nugget_follow_the_line_tip. */
export const NUGGET_ID = /^[a-z]+(-[a-z]+)*$/;

/** Who a Nugget is for (NG-1): a grade band, or adults and teachers. */
export const BANDS = ['3-4', '5-6', '7-9', 'advanced', 'adults', 'teachers'] as const;
export type Band = (typeof BANDS)[number];

/** The grades of a school band, for its CAPS codes; the others have none. */
export const BAND_GRADES: Record<Band, readonly number[]> = {
  '3-4': [3, 4],
  '5-6': [5, 6],
  '7-9': [7, 8, 9],
  advanced: [],
  adults: [],
  teachers: []
};

/**
 * The tools a Nugget opens (NG-1). The simulator comes first (NG-a); the lab, Machines Try it,
 * Cyber, AI Lab, Junior and course modules come with NG-i.
 */
export const TOOLS = ['simulator'] as const;

/** The most a Bona tip may be: one short line, read on a small phone. */
export const TIP_MAX = 160;

const worldId = z.string().regex(NUGGET_ID);

export const nuggetSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'Nugget ids are lower-case words joined by "-", no numbers'),
    tool: z.enum(TOOLS),
    /** The robot world it opens in (content/worlds). */
    world: worldId,
    /** Other worlds the same program must also work on, for the third star (NG-3). */
    maps: z.array(worldId).min(1).max(3),
    /** A starting program in the Nugget's folder (start.rfa.json), or null for an empty one. */
    start: z.literal('start').nullable().default(null),
    /** What the program must do, reusing the lessons' program checks (NG-1, PY-5). */
    checks: z
      .array(
        z.discriminatedUnion('check', [
          z.object({ check: z.literal('runs') }).strict(),
          z.object({ check: z.literal('goal') }).strict(),
          z
            .object({
              check: z.literal('number'),
              min: z.number().int().min(0).max(9),
              max: z.number().int().min(0).max(9)
            })
            .strict()
            .refine((c) => c.min <= c.max, 'min is not more than max')
        ])
      )
      .min(1)
      .max(5)
      .refine((cs) => cs.some((c) => c.check === 'goal'), {
        message: 'a simulator Nugget needs a goal check (its world says when the goal is reached)'
      })
      .refine((cs) => new Set(cs.map((c) => JSON.stringify(c))).size === cs.length, {
        message: 'a check is listed twice'
      }),
    /** The most blocks (or lines of typed Python) for the "short" star (NG-3). */
    short: z.number().int().min(1).max(200),
    band: z.enum(BANDS),
    /** A team level (NG-17): made for two, a driver and a navigator, in Build together. */
    team: z.boolean().default(false),
    /**
     * The map given in the program (NG-14): every world is a maze, and the starting program's
     * `MAZE = []` line is filled with the maze shown before each run (given-map.ts).
     */
    given_map: z.boolean().default(false),
    /**
     * The posts given in the program (NG-14, sorting): every world is a row of numbered posts, and
     * the starting program's `POSTS = []` line is filled with their numbers before each run
     * (given-posts.ts).
     */
    given_posts: z.boolean().default(false),
    /**
     * Uses the AI Lab (NG-14): the level's program trains a small model in the simulator. Listed
     * only where the AI Lab is shown (its switch and module), like the AI Lab itself.
     */
    ai_lab: z.boolean().default(false),
    /** CAPS codes where they fit, read with the band's grades (none for adults and teachers). */
    caps: z.array(z.string()).default([]),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type Nugget = z.infer<typeof nuggetSchema>;

/** Is a Nugget listed in this build? A level that trains a model (NG-14) needs the AI Lab shown. */
export const nuggetListed = (n: Pick<Nugget, 'ai_lab'>, aiLabOn: boolean): boolean =>
  !n.ai_lab || aiLabOn;

const under = (id: string) => id.replace(/-/g, '_');

/** The i18n key of one of a Nugget's words. */
export const nuggetKey = (id: string, word: 'title' | 'goal' | 'tip'): string =>
  `nugget_${under(id)}_${word}`;

export interface NuggetKnown {
  folder: string;
  /** Every world: whether it's published, and whether it's a maze course. */
  worlds: ReadonlyMap<string, { published: boolean; maze?: boolean; posts?: boolean }>;
  /** The English words (content/i18n/en.json). */
  words: Readonly<Record<string, string>>;
  /** Whether the folder has start.rfa.json, its problem if it doesn't open, its typed Python. */
  start: { present: boolean; problem?: string; code?: string };
  /** CAPS problems for these codes in these grades (packages/settings capsProblems). */
  caps: (codes: readonly string[], grades: readonly number[]) => string[];
}

/** Problems that fail the build for one Nugget (raw JSON from its folder). */
export function nuggetProblems(raw: unknown, known: NuggetKnown): string[] {
  const at = `nugget "${known.folder}"`;
  const parsed = nuggetSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const n = parsed.data;
  const problems: string[] = [];
  if (n.id !== known.folder) problems.push(`${at}: id "${n.id}" must match the folder name`);
  if (n.status === 'published' && n.reviewed_by === null)
    problems.push(`${at}: a published Nugget needs reviewed_by (a person must review it first)`);
  const all = [n.world, ...n.maps];
  if (new Set(all).size !== all.length)
    problems.push(`${at}: maps must be other worlds than "${n.world}", each once`);
  for (const id of all) {
    const world = known.worlds.get(id);
    if (!world) problems.push(`${at}: world "${id}" not found in content/worlds`);
    else if (n.status === 'published' && !world.published)
      problems.push(`${at}: a published Nugget can only use published worlds ("${id}" is not)`);
  }
  if (n.start !== null && !known.start.present)
    problems.push(`${at}: start is "start" but content/nuggets/${n.id}/start.rfa.json is missing`);
  if (n.start === null && known.start.present)
    problems.push(`${at}: start.rfa.json is in the folder but start is null`);
  if (known.start.problem) problems.push(`${at}: start.rfa.json: ${known.start.problem}`);
  if (n.given_map) {
    for (const id of all)
      if (known.worlds.get(id) && !known.worlds.get(id)?.maze)
        problems.push(`${at}: given_map needs maze worlds ("${id}" isn't a maze course)`);
    if (!known.start.code || !/^MAZE[ \t]*=/m.test(known.start.code))
      problems.push(`${at}: given_map needs a starting program in Python with a "MAZE = []" line`);
  }
  if (n.given_posts) {
    if (n.given_map) problems.push(`${at}: a Nugget gives the map or the posts, not both`);
    for (const id of all)
      if (known.worlds.get(id) && !known.worlds.get(id)?.posts)
        problems.push(
          `${at}: given_posts needs sorting worlds ("${id}" isn't a row of posts that its goal visits, then stops in)`
        );
    if (!known.start.code || !/^POSTS[ \t]*=/m.test(known.start.code))
      problems.push(
        `${at}: given_posts needs a starting program in Python with a "POSTS = []" line`
      );
  }
  const grades = BAND_GRADES[n.band];
  if (n.caps.length > 0 && grades.length === 0)
    problems.push(`${at}: only school bands (Grades 3–9) take CAPS codes`);
  else for (const p of known.caps(n.caps, grades)) problems.push(`${at}: caps: ${p}`);
  for (const word of ['title', 'goal', 'tip'] as const) {
    const key = nuggetKey(n.id, word);
    const text = known.words[key];
    if (text === undefined) problems.push(`${at}: add "${key}" to content/i18n/en.json`);
    else if (word === 'tip' && text.length > TIP_MAX)
      problems.push(`${at}: Bona's tip is ${text.length} characters, at most ${TIP_MAX}`);
  }
  return problems;
}

/**
 * The checks every kind of Nugget shares (NG-1): the id is its folder, a published one is
 * reviewed, CAPS codes fit the band's grades, and its three words exist (the tip short enough).
 */
export function sharedProblems(
  n: { id: string; status: string; reviewed_by: string | null; band: Band; caps: string[] },
  known: Pick<NuggetKnown, 'folder' | 'words' | 'caps'>
): string[] {
  const at = `nugget "${known.folder}"`;
  const problems: string[] = [];
  if (n.id !== known.folder) problems.push(`${at}: id "${n.id}" must match the folder name`);
  if (n.status === 'published' && n.reviewed_by === null)
    problems.push(`${at}: a published Nugget needs reviewed_by (a person must review it first)`);
  const grades = BAND_GRADES[n.band];
  if (n.caps.length > 0 && grades.length === 0)
    problems.push(`${at}: only school bands (Grades 3–9) take CAPS codes`);
  else for (const p of known.caps(n.caps, grades)) problems.push(`${at}: caps: ${p}`);
  for (const word of ['title', 'goal', 'tip'] as const) {
    const key = nuggetKey(n.id, word);
    const text = known.words[key];
    if (text === undefined) problems.push(`${at}: add "${key}" to content/i18n/en.json`);
    else if (word === 'tip' && text.length > TIP_MAX)
      problems.push(`${at}: Bona's tip is ${text.length} characters, at most ${TIP_MAX}`);
  }
  return problems;
}
