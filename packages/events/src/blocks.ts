// The event block library (event builder spec EV-1, ADR-0026). A block is one piece of event
// functionality: code, with a settings schema (data), what it does, the screens it adds and what it
// records. Templates (content/events) compose blocks and set their settings. This first set is
// today's competition formats (CPT-1 to CPT-7) as blocks, with today's rules as the defaults; the
// blocks the ITU event needs join in EV-c to EV-f.
import { z } from 'astro/zod';

/** Brackets competitions run in today (competitions spec §2; the database checks the same). */
export const BRACKETS = ['R-3', '4-6', '7-9', 'adults', 'teachers', 'no_fee'] as const;
/** Today's six inspection items (migration 0052, inspection_items()). */
export const INSPECTION_ITEMS = [
  'size',
  'battery',
  'no_mains',
  'no_coin_cells',
  'safe_edges',
  'own_work'
] as const;
/** Today's showcase criteria, each 0 to 5 (migration 0050, rubric_points()). */
export const RUBRIC_CRITERIA = ['works', 'design', 'explain', 'teamwork'] as const;
/** Awards beyond placings (CPT-4d). */
export const AWARD_KINDS = [
  'teamwork',
  'design',
  'code',
  'rising_star',
  'problem_solver',
  'judges',
  'own'
] as const;
/** Match-play tie-breakers, in the order the organiser chooses (migration 0054). */
export const TIEBREAKS = ['points', 'difference', 'scored', 'penalties'] as const;

const unique = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;

/** What a block does in an event: how it scores, or what it adds around the scoring. */
export type BlockRole = 'entry' | 'scoring' | 'event_day' | 'results';

export interface Block<S extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;
  version: number;
  role: BlockRole;
  /** What it does, for the library list and the template builder. */
  about: string;
  /** Screens it adds (for the builder's summary). */
  screens: readonly string[];
  /** What it records. */
  records: readonly string[];
  /** Blocks this one needs in the same template (each by id). */
  requires: readonly string[];
  /** Blocks it can't share a template with. */
  excludes: readonly string[];
  settings: S;
}

const block = <S extends z.ZodTypeAny>(b: Block<S>): Block<S> => b;

export const registration = block({
  id: 'registration',
  version: 1,
  role: 'entry',
  about:
    'Who may enter: platform teams (classes, clubs, families, as today), team size, brackets and entry (own, invited or open).',
  screens: ['set-up form', 'invitations', 'team list'],
  records: ['teams and their members (Learner IDs, never names on public pages)'],
  requires: [],
  excludes: [],
  settings: z
    .object({
      team_min: z.number().int().min(1).max(4),
      team_max: z.number().int().min(1).max(4),
      brackets: z.array(z.enum(BRACKETS)).min(1).max(6).refine(unique, 'each bracket once'),
      entry: z.enum(['own', 'invited', 'open'])
    })
    .strict()
    .refine((s) => s.team_min <= s.team_max, {
      message: 'team_min is more than team_max',
      path: ['team_min']
    })
});

export const simulatorEntries = block({
  id: 'simulator_entries',
  version: 1,
  role: 'scoring',
  about:
    "Entries run in the simulator (CPT-2): a world or course, a season's courses, or a maze drawn for the day; each entry rerun headless and checked (CP-5a).",
  screens: ['enter from the editor', 'leaderboard', 'runs to check'],
  records: ['entries: the program, its run, seed and inputs', 'rerun results'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      world: z.enum(['course', 'season', 'maze']),
      max_attempts: z.number().int().min(1).max(20),
      rerun: z.literal(true)
    })
    .strict()
});

export const checkIn = block({
  id: 'check_in',
  version: 1,
  role: 'event_day',
  about: 'Team check-in at the venue (CPT-4b); works offline.',
  screens: ['check-in', 'big screen'],
  records: ['who arrived, and when'],
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

export const inspection = block({
  id: 'inspection',
  version: 1,
  role: 'event_day',
  about:
    'Robot inspection before the first run: passed, fix and come back, or failed with a reason (CPT-4b).',
  screens: ['inspection checklist'],
  records: ['each team’s inspection result and reason'],
  requires: ['check_in'],
  excludes: [],
  settings: z
    .object({
      items: z.array(z.enum(INSPECTION_ITEMS)).min(1).refine(unique, 'each item once')
    })
    .strict()
});

export const timedRun = block({
  id: 'timed_run',
  version: 1,
  role: 'scoring',
  about:
    'A timed run (CPT-4): the time plus a penalty per fault, or did not finish; ranked by the best run.',
  screens: ['judge: timer and penalties', 'micro:bit timing gate', 'leaderboard'],
  records: ['each run’s time, penalties and did-not-finish, by judge'],
  requires: ['registration', 'inspection'],
  excludes: [],
  settings: z
    .object({
      penalty_seconds: z.number().int().min(1).max(60),
      max_penalties: z.number().int().min(1).max(50)
    })
    .strict()
});

export const rubric = block({
  id: 'rubric',
  version: 1,
  role: 'scoring',
  about:
    'A showcase judged with a rubric (CPT-4): each criterion 0 to its maximum; totals far apart are flagged for the head judges.',
  screens: ['judge: rubric', 'head judges'],
  records: ['each judge’s rubric per run'],
  requires: ['registration', 'inspection'],
  excludes: [],
  settings: z
    .object({
      criteria: z
        .array(z.object({ id: z.enum(RUBRIC_CRITERIA), max: z.number().int().min(1).max(10) }))
        .min(1)
        .refine((c) => unique(c.map((x) => x.id)), 'each criterion once'),
      spread_flag: z.number().int().min(1).max(40)
    })
    .strict()
});

export const matchPlay = block({
  id: 'match_play',
  version: 1,
  role: 'scoring',
  about:
    'Robot matches (CPT-4c): groups (or none), then a knockout with byes to the top seeds and an optional third-place match.',
  screens: ['referee: match result', 'groups and knockout', 'big screen'],
  records: ['each match’s result, score and penalties'],
  requires: ['registration', 'inspection'],
  excludes: ['timed_run', 'rubric'],
  settings: z
    .object({
      groups: z.number().int().min(0).max(16),
      advance: z.number().int().min(1).max(8),
      third_place: z.boolean(),
      tiebreak: z.array(z.enum(TIEBREAKS)).min(1).max(4).refine(unique, 'each tie-breaker once'),
      win_points: z.number().int().min(1).max(10),
      draw_points: z.number().int().min(0).max(10)
    })
    .strict()
});

export const awards = block({
  id: 'awards',
  version: 1,
  role: 'results',
  about:
    'Places from the ranking, and awards beyond placings chosen by the judges after interviews (CPT-4d, CPT-5).',
  screens: ['judging sessions', 'deliberation', 'results'],
  records: ['places and awards, confirmed by the organiser'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      kinds: z.array(z.enum(AWARD_KINDS)).refine(unique, 'each award once')
    })
    .strict()
});

export const certificates = block({
  id: 'certificates',
  version: 1,
  role: 'results',
  about: 'Certificates for places, awards and taking part, in our design (CPT-5).',
  screens: ['certificates'],
  records: ['certificates issued'],
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

/** The library: every block, by id. A new version of a block is a new entry here. */
export const LIBRARY: readonly Block[] = [
  registration,
  simulatorEntries,
  checkIn,
  inspection,
  timedRun,
  rubric,
  matchPlay,
  awards,
  certificates
];

export const findBlock = (id: string, version: number): Block | undefined =>
  LIBRARY.find((b) => b.id === id && b.version === version);
