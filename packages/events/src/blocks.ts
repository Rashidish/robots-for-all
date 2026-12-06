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
  /**
   * A starting value for each setting the builder edits as JSON (lists of objects such as a
   * mission sheet's items); it must pass the schema with the block's other blank settings.
   */
  examples?: Record<string, unknown>;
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
export const LIBRARY: Block[] = [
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

// --- Registration for outside events (EV-10 to EV-12; EV-c) -----------------------------------

/** What a guest registration may ask, from a fixed list (EV-10): nothing else is ever asked. */
export const GUEST_FIELDS = [
  'team_name',
  'member_names',
  'birth_year',
  'school',
  'province',
  'coach_name',
  'coach_email',
  'robot_name'
] as const;

/** Category names a template can use (their words are i18n keys, event_category_<id>). */
export const CATEGORY_IDS = [
  'junior',
  'senior',
  'open',
  'primary',
  'secondary',
  'under_twelve',
  'under_fifteen',
  'under_nineteen'
] as const;

/** Consents a registration can ask for (EV-12); wording per template, a parent's for children. */
export const CONSENT_KINDS = [
  'take_part',
  'media_organiser',
  'media_outside_body',
  'results_public',
  'names_to_outside_body'
] as const;

/**
 * Registration, version 2 (EV-10): platform teams and/or guest teams without accounts, up to 8
 * members, the fields asked, a maximum number of teams and the organiser's approval. Guest teams
 * need the guest_teams legal switch on (checked by the server when an event opens).
 */
export const registrationV2 = block({
  id: 'registration',
  version: 2,
  role: 'entry',
  about:
    'Who may enter: platform teams and/or guest teams without accounts (behind the guest_teams legal switch), 1 to 8 members, the fields asked from a fixed list, a coach of 18 or over, a deadline, a maximum and the organiser’s approval.',
  screens: ['registration form', 'team list', 'approval'],
  records: [
    'teams; guest members’ names and birth years encrypted, deleted 12 months after the event'
  ],
  requires: [],
  excludes: [],
  settings: z
    .object({
      platform_teams: z.boolean(),
      guest_teams: z.boolean(),
      team_min: z.number().int().min(1).max(8),
      team_max: z.number().int().min(1).max(8),
      fields: z
        .array(z.enum(GUEST_FIELDS))
        .min(1)
        .refine(unique, 'each field once')
        .refine((f) => f.includes('team_name'), 'a registration always asks the team name'),
      coach_min_age: z.literal(18),
      deadline_days: z.number().int().min(0).max(60),
      max_teams: z.number().int().min(2).max(500),
      approval: z.boolean()
    })
    .strict()
    .refine((s) => s.team_min <= s.team_max, {
      message: 'team_min is more than team_max',
      path: ['team_min']
    })
    .refine((s) => s.platform_teams || s.guest_teams, {
      message: 'let platform teams, guest teams or both register',
      path: ['guest_teams']
    })
    .refine(
      (s) =>
        !s.guest_teams || (s.fields.includes('coach_name') && s.fields.includes('coach_email')),
      { message: 'guest teams need a coach name and email', path: ['fields'] }
    )
});

/**
 * Categories (EV-11): by grade band (today's brackets), by birth year or by age on 31 December of
 * the event's year. A mixed team goes by its oldest member; teams compete only within theirs.
 */
export const categories = block({
  id: 'categories',
  version: 1,
  role: 'entry',
  about:
    'Categories by birth year or age (oldest member decides), each with its own range; teams compete only within their category.',
  screens: ['category on the team list', 'rankings per category'],
  records: ['each team’s category'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      by: z.enum(['birth_year', 'age']),
      ranges: z
        .array(
          z.object({
            id: z.enum(CATEGORY_IDS),
            from: z.number().int().min(3).max(2100),
            to: z.number().int().min(3).max(2100)
          })
        )
        .min(1)
        .max(8)
        .refine((r) => unique(r.map((x) => x.id)), 'each category once')
        .refine((r) => r.every((x) => x.from <= x.to), 'each range runs from low to high')
        .refine(
          (r) => r.every((a, i) => r.every((b, j) => i === j || a.to < b.from || b.to < a.from)),
          'ranges overlap'
        )
    })
    .strict()
    .refine((s) => s.ranges.every((r) => (s.by === 'age' ? r.to <= 99 : r.from >= 1900)), {
      message: 'ages run from 3 to 99; birth years from 1900',
      path: ['ranges']
    })
});

/** Consents (EV-12): recorded per participant with time and wording version. */
export const consents = block({
  id: 'consents',
  version: 1,
  role: 'entry',
  about:
    'The consents each participant needs before their team can start, a parent’s for children, recorded with the time and the wording version.',
  screens: ['consent form', 'missing consents on the team list'],
  records: ['each participant’s consents, when, by whom (participant or parent) and wording'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      kinds: z
        .array(z.enum(CONSENT_KINDS))
        .min(1)
        .refine(unique, 'each consent once')
        .refine((k) => k.includes('take_part'), 'every registration asks consent to take part'),
      wording_version: z.number().int().min(1).max(999),
      parent_for_children: z.literal(true)
    })
    .strict()
});

LIBRARY.push(registrationV2, categories, consents);

// --- Scoring for outside rulebooks (EV-17, EV-18, EV-23; EV-d) ----------------------------------

/** An id a template's author chooses (a mission, item, bonus, penalty or game piece). */
const SLUG = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'lower-case letters, digits and _ (start with a letter)');
/** The words shown for it (English source; translated with the template, like lessons). */
const LABEL = z.string().trim().min(1).max(80);

/**
 * Round timer (EV-17): length, counting down or up, whether the timer starts before the robots,
 * what a reset does (the rulebook's "reset keeps time and penalties" or a fresh start), and whether
 * a team may stop early.
 */
export const roundTimer = block({
  id: 'round_timer',
  version: 1,
  role: 'event_day',
  about:
    'A round timer on the referee’s phone and the big screen: length, countdown or count-up, timer before robots, what a reset does, early stop.',
  screens: ['referee: timer', 'big screen: timer'],
  records: ['each round’s start, resets and stop time'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      seconds: z.number().int().min(30).max(600),
      direction: z.enum(['down', 'up']),
      start: z.enum(['timer_first', 'together']),
      reset: z.enum(['keep_time_and_penalties', 'restart']),
      early_stop: z.boolean()
    })
    .strict()
});

const sheetItem = z
  .object({
    id: SLUG,
    label: LABEL,
    /** Points for each one counted (for example each piece in its zone). */
    points: z.number().int().min(1).max(500),
    /** The most that count, when the rulebook caps it. */
    max: z.number().int().min(1).max(100).optional()
  })
  .strict();
const sheetBonus = z
  .object({
    id: SLUG,
    label: LABEL,
    points: z.number().int().min(1).max(500),
    /** Every condition must hold: item counted at least this many times. */
    all_of: z
      .array(z.object({ item: SLUG, at_least: z.number().int().min(1).max(100) }).strict())
      .min(1)
      .max(8)
  })
  .strict();
const sheetPenalty = z
  .object({
    id: SLUG,
    label: LABEL,
    /** Points taken off for each one. */
    points: z.number().int().min(1).max(500),
    max: z.number().int().min(1).max(100).optional()
  })
  .strict();
export const sheetSchema = z
  .object({
    /** A category id from the categories block, or "all". */
    category: z.enum(['all', ...CATEGORY_IDS]),
    items: z.array(sheetItem).min(1).max(30),
    bonuses: z.array(sheetBonus).max(10),
    penalties: z.array(sheetPenalty).max(10),
    /** Whether a round's total can go below zero (most rulebooks say no). */
    floor_zero: z.boolean()
  })
  .strict()
  .refine((s) => unique([...s.items, ...s.bonuses, ...s.penalties].map((x) => x.id)), {
    message: 'each item, bonus and penalty id once',
    path: ['items']
  })
  .refine(
    (s) => s.bonuses.every((b) => b.all_of.every((c) => s.items.some((i) => i.id === c.item))),
    {
      message: 'a bonus names an item that isn’t on the sheet',
      path: ['bonuses']
    }
  );
export type Sheet = z.infer<typeof sheetSchema>;

/**
 * Mission score sheet (EV-18): items with points per count (with an optional maximum), bonuses
 * with conditions, and penalties, per category (Junior and Senior can differ). The referee enters
 * counts on the phone; the total is computed, and the printed sheet matches the phone screen.
 */
export const missionSheet = block({
  id: 'mission_sheet',
  version: 1,
  role: 'scoring',
  about:
    'A mission score sheet: items with points per count (and a maximum), bonuses with conditions and penalties, per category; the referee enters counts and the total is computed.',
  screens: ['referee: score sheet', 'printed score sheet', 'big screen: round scores'],
  records: ['each round’s counts per item and penalty, by referee (totals recomputed from them)'],
  requires: ['registration', 'inspection'],
  excludes: ['timed_run', 'rubric', 'match_play'],
  settings: z
    .object({
      sheets: z
        .array(sheetSchema)
        .min(1)
        .max(8)
        .refine((s) => unique(s.map((x) => x.category)), 'one sheet per category')
        .refine(
          (s) => s.length === 1 || s.every((x) => x.category !== 'all'),
          'one sheet for all, or one per category'
        )
    })
    .strict(),
  examples: {
    sheets: [
      {
        category: 'all',
        items: [
          { id: 'piece_in_zone', label: 'Piece in its zone', points: 10, max: 6 },
          { id: 'robot_parked', label: 'Robot parked at the end', points: 20, max: 1 }
        ],
        bonuses: [
          {
            id: 'all_pieces',
            label: 'Every piece in its zone',
            points: 30,
            all_of: [{ item: 'piece_in_zone', at_least: 6 }]
          }
        ],
        penalties: [{ id: 'touch', label: 'Robot touched during the run', points: 5, max: 3 }],
        floor_zero: true
      }
    ]
  }
});

/**
 * Field set-up draw (EV-23): random positions for game pieces drawn at the start of each round
 * (or once for the event), the same on both halves when the template says so, shown to referees
 * and on the big screen.
 */
export const fieldDraw = block({
  id: 'field_draw',
  version: 1,
  role: 'event_day',
  about:
    'Random positions for game pieces, drawn each round or once, the same on both halves when mirrored; shown to referees and on the big screen.',
  screens: ['referee: field set-up', 'big screen: field set-up'],
  records: ['each draw: its seed and the positions'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      /** Numbered positions on the field (the rulebook's drawing). */
      positions: z.number().int().min(2).max(30),
      pieces: z
        .array(
          z.object({ id: SLUG, label: LABEL, count: z.number().int().min(1).max(10) }).strict()
        )
        .min(1)
        .max(8)
        .refine((p) => unique(p.map((x) => x.id)), 'each piece once'),
      when: z.enum(['each_round', 'once']),
      mirrored: z.boolean()
    })
    .strict()
    .refine((s) => s.pieces.reduce((n, p) => n + p.count, 0) <= s.positions, {
      message: 'more pieces than positions',
      path: ['pieces']
    }),
  examples: { pieces: [{ id: 'red_block', label: 'Red block', count: 2 }] }
});

LIBRARY.push(roundTimer, missionSheet, fieldDraw);
