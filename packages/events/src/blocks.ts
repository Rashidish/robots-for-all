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

/** Who uses a block's screens on the day (event builder EV-56, EV-57). */
export const BLOCK_USERS = ['organiser', 'desk', 'judge', 'big_screen'] as const;
export type BlockUser = (typeof BLOCK_USERS)[number];

export interface Block<S extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;
  version: number;
  role: BlockRole;
  /** What it does, for the library list and the template builder. */
  about: string;
  /** Screens it adds (for the builder's summary). */
  screens: readonly string[];
  /** Who uses its screens (EV-57). */
  uses: readonly BlockUser[];
  /**
   * Whether it collects or shows children's data: its fixed rules show in the cart (EV-61) and
   * its schema holds the limits, so no organiser can turn them off.
   */
  children: boolean;
  /** The exports and post-event report statistics it feeds (EXPORT_FILES, REPORT_FILLS; EV-57). */
  feeds: readonly string[];
  /** What it records. */
  records: readonly string[];
  /**
   * The module that switches it for each kind of organiser and organisation (EV-50), when it has
   * its own; the database holds the same (event_services.module).
   */
  module?: string;
  /** Blocks this one needs in the same template (each by id). */
  requires: readonly string[];
  /** Blocks it can't share a template with. */
  excludes: readonly string[];
  /**
   * The scoring block whose marks this one sets how to work out (EV-SF-g1): the two count as one
   * scoring block in a cart or template, so the project rubric can sit with the exhibition.
   */
  refines?: string;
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
  uses: ['organiser'],
  children: true,
  feeds: ['team_list', 'participation', 'teams', 'participants', 'female', 'male', 'schools'],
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
  uses: ['organiser', 'big_screen'],
  children: true,
  feeds: ['results', 'rounds_scored'],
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
  uses: ['desk', 'big_screen'],
  children: true,
  feeds: ['teams_arrived'],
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
  uses: ['desk'],
  children: false,
  feeds: ['teams_passed_inspection'],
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
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: ['results', 'rounds_scored'],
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
  uses: ['judge'],
  children: false,
  feeds: ['results', 'judging_panel', 'judges'],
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
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: ['results', 'rounds_scored'],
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
  uses: ['organiser'],
  children: true,
  feeds: ['winners'],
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
  uses: ['organiser'],
  children: true,
  feeds: [],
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
  uses: ['organiser'],
  children: true,
  feeds: ['team_list', 'participation', 'teams', 'participants', 'female', 'male', 'schools'],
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
  uses: ['organiser'],
  children: false,
  feeds: ['categories'],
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
  uses: ['organiser', 'desk'],
  children: true,
  feeds: [],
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
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: [],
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
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: ['results', 'rounds_scored'],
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
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: [],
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

/**
 * Field set-up draw, version 2 (EV-23): as version 1, for the categories listed only (an outside
 * rulebook can draw at random for Senior while Junior keeps a fixed layout); an empty list draws
 * for every team.
 */
export const fieldDrawV2 = block({
  id: 'field_draw',
  version: 2,
  role: 'event_day',
  about:
    'Random positions for game pieces, drawn each round or once, the same on both halves when mirrored, for every team or only the categories listed; shown to referees and on the big screen.',
  screens: ['referee: field set-up', 'big screen: field set-up'],
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: [],
  records: ['each draw: its seed and the positions'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      positions: z.number().int().min(2).max(30),
      pieces: z
        .array(
          z.object({ id: SLUG, label: LABEL, count: z.number().int().min(1).max(10) }).strict()
        )
        .min(1)
        .max(8)
        .refine((p) => unique(p.map((x) => x.id)), 'each piece once'),
      when: z.enum(['each_round', 'once']),
      mirrored: z.boolean(),
      /** The categories drawn for (from the categories block); empty: every team. */
      categories: z.array(z.enum(CATEGORY_IDS)).max(8).refine(unique, 'each category once')
    })
    .strict()
    .refine((s) => s.pieces.reduce((n, p) => n + p.count, 0) <= s.positions, {
      message: 'more pieces than positions',
      path: ['pieces']
    }),
  examples: { pieces: [{ id: 'red_block', label: 'Red block', count: 2 }] }
});

LIBRARY.push(roundTimer, missionSheet, fieldDraw, fieldDrawV2);

/** Roles a badge can carry (EV-13). */
export const BADGE_ROLES = [
  'participant',
  'coach',
  'referee',
  'judge',
  'organiser',
  'volunteer'
] as const;

/**
 * Accreditation (EV-13): check-in plus printable badges per role. A badge carries the event's
 * name, the role, and a team name or nickname; never a surname, photo or birth year.
 */
export const accreditation = block({
  id: 'accreditation',
  version: 1,
  role: 'event_day',
  about:
    'Printable badges per role (participant, coach, referee, judge, organiser, volunteer) with the event name, role and team name; no surnames or photos.',
  screens: ['printed badges'],
  uses: ['desk'],
  children: false,
  feeds: [],
  records: ['badges printed per role (counts only)'],
  requires: ['check_in'],
  excludes: [],
  settings: z
    .object({
      roles: z.array(z.enum(BADGE_ROLES)).min(1).refine(unique, 'each role once'),
      per_page: z.number().int().min(2).max(8),
      show_team: z.boolean()
    })
    .strict()
});

const inspectionItem = z
  .object({
    id: SLUG,
    label: LABEL,
    /** Yes or no ("emergency stop"), or a measurement with limits ("width in mm"). */
    kind: z.enum(['yes_no', 'measure']),
    unit: z.enum(['mm', 'cm', 'g', 'kg', 's', 'V']).optional(),
    min: z.number().min(0).max(100000).optional(),
    max: z.number().min(0).max(100000).optional(),
    /** Whether a robot fails inspection on this item (otherwise it is a note to fix). */
    fails: z.boolean()
  })
  .strict()
  .refine((i) => i.kind === 'yes_no' || (i.unit !== undefined && (i.min ?? i.max) !== undefined), {
    message: 'a measurement needs its unit and a limit',
    path: ['unit']
  })
  .refine((i) => i.min === undefined || i.max === undefined || i.min <= i.max, {
    message: 'min is more than max',
    path: ['min']
  });
export type InspectionItem = z.infer<typeof inspectionItem>;

/** Today's six items as a version 2 list (all yes or no, all failing a robot). */
export const DEFAULT_INSPECTION: InspectionItem[] = [
  { id: 'size', label: 'Fits the size limit', kind: 'yes_no', fails: true },
  { id: 'battery', label: 'Battery power only', kind: 'yes_no', fails: true },
  { id: 'no_mains', label: 'Nothing plugs into the wall', kind: 'yes_no', fails: true },
  { id: 'no_coin_cells', label: 'No coin or button cells', kind: 'yes_no', fails: true },
  { id: 'safe_edges', label: 'No sharp edges or points', kind: 'yes_no', fails: true },
  { id: 'own_work', label: 'The team built and coded it', kind: 'yes_no', fails: true }
];

/**
 * Inspection checklist (EV-14): any items, yes/no or a measurement with limits; which items fail
 * a robot; re-inspection after a fix, up to a number of times.
 */
export const inspectionV2 = block({
  id: 'inspection',
  version: 2,
  role: 'event_day',
  about:
    'Robot inspection before the first run from the template’s checklist: yes/no items and measurements with limits, which fail a robot, and re-inspection after a fix.',
  screens: ['inspection checklist', 'printed checklist'],
  uses: ['desk'],
  children: false,
  feeds: ['teams_passed_inspection'],
  records: ['each team’s answers per item, the result and the attempt'],
  requires: ['check_in'],
  excludes: [],
  settings: z
    .object({
      items: z
        .array(inspectionItem)
        .min(1)
        .max(30)
        .refine((xs) => unique(xs.map((x) => x.id)), 'each item once'),
      attempts: z.number().int().min(1).max(5)
    })
    .strict(),
  examples: { items: DEFAULT_INSPECTION }
});

/** Practice slots (EV-15): practice boards and slot length; an absent team's slot passes on. */
export const practice = block({
  id: 'practice',
  version: 1,
  role: 'event_day',
  about:
    'Practice slots on practice boards before the rounds; an absent team’s slot passes to the next team.',
  screens: ['practice schedule', 'big screen: practice'],
  uses: ['organiser', 'big_screen'],
  children: false,
  feeds: [],
  records: ['each practice slot: board, time and team'],
  requires: ['check_in'],
  excludes: [],
  settings: z
    .object({
      boards: z.number().int().min(1).max(20),
      slot_minutes: z.number().int().min(2).max(30),
      slots_per_team: z.number().int().min(1).max(5)
    })
    .strict()
});

/**
 * Boards and pairing (EV-16): boards or tables, one team per board or two on paired halves,
 * random balanced pairing (no repeat pairs while others are possible, byes shared out), and
 * rotation between boards.
 */
export const boards = block({
  id: 'boards',
  version: 1,
  role: 'event_day',
  about:
    'Competition boards: one team at a time, or two on paired halves with random balanced pairing; teams rotate between boards from round to round.',
  screens: ['round schedule', 'big screen: who plays where'],
  uses: ['organiser', 'big_screen'],
  children: false,
  feeds: [],
  records: ['each round’s pairs and boards, with the seed'],
  requires: ['registration'],
  excludes: ['match_play'],
  settings: z
    .object({
      boards: z.number().int().min(1).max(30),
      per_board: z.number().int().min(1).max(2),
      pairing: z.enum(['random_balanced', 'in_order']),
      rotate: z.boolean()
    })
    .strict()
});

/** Qualifying tie-breakers, in the order the template lists them (EV-21). */
export const QUALIFYING_TIEBREAKS = [
  'highest_round',
  'total',
  'fewest_absences',
  'fewest_penalties',
  'lot'
] as const;

/**
 * Qualifying and ranking (EV-21): the number of rounds; ranking by best round, sum, average or
 * best n; and an ordered list of tie-breakers ending, if chosen, in a draw by lot.
 */
export const qualifying = block({
  id: 'qualifying',
  version: 1,
  role: 'results',
  about:
    'Qualifying rounds and the ranking: best round, sum, average or best n, then the tie-breakers in order (highest round, total, fewest absences, fewest penalties, draw by lot).',
  screens: ['ranking', 'big screen: ranking'],
  uses: ['organiser', 'big_screen'],
  children: false,
  feeds: ['results'],
  records: ['the ranking and the tie-breaker that decided each tie'],
  // Rounds scored in points; timed runs and showcases keep their own ranking.
  requires: ['registration', 'mission_sheet'],
  excludes: ['match_play'],
  settings: z
    .object({
      rounds: z.number().int().min(1).max(10),
      rank_by: z.enum(['best', 'sum', 'average', 'best_n']),
      best_n: z.number().int().min(1).max(10),
      tiebreak: z
        .array(z.enum(QUALIFYING_TIEBREAKS))
        .min(1)
        .max(5)
        .refine(unique, 'each tie-breaker once')
    })
    .strict()
    .refine((s) => s.rank_by !== 'best_n' || s.best_n <= s.rounds, {
      message: 'best_n is more than the rounds',
      path: ['best_n']
    })
});

/**
 * Knockout by score (EV-22): the top 4, 8 or 16 from qualifying, crossed (1 v last); the higher
 * score wins, a tie is replayed once and then the better qualifying rank wins; a third-place
 * match if chosen.
 */
export const knockoutScore = block({
  id: 'knockout_score',
  version: 1,
  role: 'results',
  about:
    'A knockout from the qualifying ranking: top 4, 8 or 16, crossed (1 v last); higher score wins; a tie is replayed, then the better qualifying rank wins; optional third place.',
  screens: ['knockout bracket', 'big screen: knockout'],
  uses: ['judge', 'big_screen'],
  children: false,
  feeds: ['results', 'winners'],
  records: ['each heat’s scores, replays and winner'],
  requires: ['qualifying'],
  excludes: ['match_play'],
  settings: z
    .object({
      advance: z.number().int().min(4).max(16),
      third_place: z.boolean()
    })
    .strict()
    .refine((s) => [4, 8, 16].includes(s.advance), {
      message: '4, 8 or 16 teams advance',
      path: ['advance']
    })
});

LIBRARY.push(accreditation, inspectionV2, practice, boards, qualifying, knockoutScore);

// --- Branding, awards and certificates (EV-24 to EV-26; EV-f) -------------------------------------

/** Where an outside organisation's branding shows (EV-26). */
export const BRANDING_PLACES = [
  'event_page',
  'big_screen',
  'badges',
  'sheets',
  'certificates'
] as const;

/**
 * The branding pack (EV-26): events hosted for an outside organisation carry its logos and colour
 * (owner decision 2026-12-06; the organiser uploads them for the event, and the colour must pass
 * WCAG AA contrast on white). Robots For All shows smaller, as "Runs on Robots For All", when
 * `runs_on` is set.
 */
export const branding = block({
  id: 'branding',
  version: 1,
  role: 'results',
  about:
    "The organiser's and any outside body's logos and colour on the event's pages, big screen, badges, sheets and certificates, with Robots For All smaller as the service provider.",
  screens: ['branding (organiser)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ["the event's logos and colour"],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      on: z.array(z.enum(BRANDING_PLACES)).min(1).refine(unique, 'each place once'),
      runs_on: z.boolean()
    })
    .strict()
});

/**
 * Awards (EV-24): places per category with their names (Winner, First runner-up…), awards beyond
 * placings, and at most `limit_per_team` awards beyond placings for one team (0: no limit), when
 * the outside body sets one.
 */
export const awardsV2 = block({
  id: 'awards',
  version: 2,
  role: 'results',
  about:
    'Places per category with their names, and awards beyond placings chosen by the judges, with a limit per team when the outside body sets one (EV-24).',
  screens: ['judging sessions', 'deliberation', 'results'],
  uses: ['organiser'],
  children: true,
  feeds: ['winners'],
  records: ['places and awards, confirmed by the organiser'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      place_names: z.array(LABEL).min(1).max(10),
      kinds: z.array(z.enum(AWARD_KINDS)).refine(unique, 'each award once'),
      limit_per_team: z.number().int().min(0).max(5)
    })
    .strict(),
  examples: { place_names: ['Winner', 'First runner-up', 'Second runner-up'] }
});

/**
 * Certificates (EV-25): our design, the branding pack's design, or off when an outside body issues
 * its own; which kinds are printed.
 */
export const certificatesV2 = block({
  id: 'certificates',
  version: 2,
  role: 'results',
  about:
    "Certificates for places, awards and taking part, in our design or the branding pack's, or off when an outside body issues its own (EV-25).",
  screens: ['certificates'],
  uses: ['organiser'],
  children: true,
  feeds: [],
  records: ['certificates issued'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      design: z.enum(['ours', 'branding', 'off']),
      taking_part: z.boolean(),
      places: z.boolean(),
      awards: z.boolean()
    })
    .strict()
    .refine((s) => s.design === 'off' || s.taking_part || s.places || s.awards, {
      message: 'choose at least one kind of certificate, or switch certificates off'
    })
});

/** The files the organiser can export after the event (EV-27). */
export const EXPORT_FILES = [
  'team_list',
  'results',
  'winners',
  'judging_panel',
  'participation'
] as const;

/**
 * Statistics a post-event report heading can be filled from (EV-27). Counts of people follow the
 * minimum group size of impact reporting: below it, the report says "fewer than N".
 */
export const REPORT_FILLS = [
  'teams',
  'participants',
  'female',
  'male',
  'categories',
  'schools',
  'teams_arrived',
  'teams_passed_inspection',
  'rounds_scored',
  'judges',
  'winners'
] as const;

/**
 * Exports (EV-27): which files the organiser can download after the event (CSV, and a page to
 * print), and the outside body's post-event report headings, each filled from one statistic.
 */
export const exportsBlock = block({
  id: 'exports',
  version: 1,
  role: 'results',
  about:
    "The team list, results, winners, judging panel and participation counts (with gender) for the organiser to download, and a post-event report under the outside body's headings (EV-27).",
  screens: ['exports (organiser)'],
  uses: ['organiser'],
  children: true,
  feeds: [],
  records: ['each export, in the audit log'],
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      files: z.array(z.enum(EXPORT_FILES)).min(1).refine(unique, 'each file once'),
      report: z.array(z.object({ heading: LABEL, fill: z.enum(REPORT_FILLS) }).strict()).max(30)
    })
    .strict(),
  examples: {
    report: [
      { heading: 'Number of teams', fill: 'teams' },
      { heading: 'Number of participants', fill: 'participants' },
      { heading: 'Girls taking part', fill: 'female' },
      { heading: 'Boys taking part', fill: 'male' }
    ]
  }
});

LIBRARY.push(branding, awardsV2, certificatesV2, exportsBlock);

// --- New blocks (EV-58), first set: programme and stream link (EV-k2a) --------------------------

/** How many rooms and sessions a programme can have (the database checks the same). */
export const PROGRAMME_LIMITS = { rooms: 30, sessions: 200, speakers: 6 } as const;

export const programme = block({
  id: 'programme',
  version: 1,
  role: 'event_day',
  about:
    "The event's programme: rooms with a capacity, and sessions with a start and end time, a room and up to six speakers (adults, or a team's nickname). Anyone who can see the event sees the agenda; a room can't hold two sessions at once.",
  screens: ['programme (organiser)', 'agenda (public)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ['rooms', 'sessions and their speakers'],
  module: 'event_programme',
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      // Shown on the event's card and the big screen's "Now and next" when on.
      now_and_next: z.boolean()
    })
    .strict()
});

export const streamLink = block({
  id: 'stream_link',
  version: 1,
  role: 'event_day',
  about:
    "A link to the organiser's own live stream for a hybrid event (https only). It opens on the stream's own site and is never embedded on our pages.",
  screens: ['stream link (organiser)', 'Watch the stream link (public)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ["the stream's address"],
  module: 'event_stream',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(programme, streamLink);

// --- New blocks (EV-58), second set: exhibitions with stand judging and people's choice (EV-k3a)

/** How many stands and criteria an exhibition can have (the database checks the same). */
export const EXHIBITION_LIMITS = { stands: 200, criteria: 8, maxPoints: 20 } as const;

export const exhibition = block({
  id: 'exhibition',
  version: 1,
  role: 'scoring',
  about:
    "An exhibition: stands (a team's, or an exhibitor's), judged with the organiser's rubric (up to eight criteria, each 0 to its maximum), and a people's choice vote: one vote per pass checked in at the event, never for your own team's stand. Results show once the organiser publishes them.",
  screens: [
    'stands and rubric (organiser)',
    'judge: stand scores',
    "stands and people's choice (public)"
  ],
  uses: ['organiser', 'judge'],
  children: false,
  feeds: [],
  records: ['stands', "each judge's stand scores", "one people's choice vote per pass"],
  module: 'event_exhibition',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(exhibition);

// --- New blocks (EV-58), third set: volunteer shifts and rosters (EV-k3b)

/** How many shifts an event has and people a shift needs (the database checks the same). */
export const SHIFT_LIMITS = { shifts: 100, needed: 50, hours: 16 } as const;

export const volunteerShifts = block({
  id: 'volunteer_shifts',
  version: 1,
  role: 'event_day',
  about:
    "Volunteer shifts and the roster: the organiser's jobs at set times, each needing a number of people. The event's staff take a shift or give it up; the organiser puts staff on and takes them off. Never more people than a shift needs, never two shifts at once; only the organiser sees who is on each.",
  screens: ['shifts and roster (organiser)', 'my shifts (staff)'],
  uses: ['organiser', 'judge'],
  children: false,
  feeds: [],
  records: ['shifts', 'who is on each shift'],
  module: 'event_shifts',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(volunteerShifts);

// --- New blocks (EV-58), fourth set: the feedback survey (EV-k3c)

/** How many questions a survey has and choices a question (the database checks the same). */
export const FEEDBACK_LIMITS = { questions: 10, choices: 5, text: 300 } as const;

export const feedbackSurvey = block({
  id: 'feedback_survey',
  version: 1,
  role: 'results',
  about:
    "A feedback survey after the event: up to ten questions (stars, a choice, or a short text for adults only), answered once each by people who were there (an adult's checked-in pass, a learner on a checked-in team). Children never get a text question. Answers are anonymous: the organiser sees counts, averages and the adults' texts, never who answered.",
  screens: ['survey questions and results (organiser)', 'the survey (people who were there)'],
  uses: ['organiser'],
  children: true,
  feeds: [],
  records: ['survey questions', 'anonymous answers'],
  module: 'event_feedback',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(feedbackSurvey);

// --- New blocks (EV-58), fifth set: the post-event impact report (EV-k3d)

/** The figures the impact report shows, in order (migration 0299, event_impact_figures). */
export const IMPACT_FIGURES = [
  'teams',
  'teams_arrived',
  'participants',
  'female',
  'male',
  'schools',
  'categories',
  'people_at_door',
  'tickets',
  'staff',
  'shift_hours',
  'sessions',
  'stands',
  'awards',
  'feedback_answers',
  'feedback_stars'
] as const;

export const impactReport = block({
  id: 'impact_report',
  version: 1,
  role: 'results',
  about:
    "A post-event impact report: counts from the event's own records (teams, learners who took part with female and male, schools, people at the door, tickets, staff and shift hours, sessions, stands, awards, feedback), people counted only in groups of the minimum size, and the organiser's few words. Published, it is frozen and shows on the event's public impact page.",
  screens: ['impact report (organiser)', 'impact page (public)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ["the organiser's story", 'a frozen copy of the figures once published'],
  module: 'event_impact',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(impactReport);

// --- New blocks (EV-58), sixth set: hackathons (EV-k3e; demo slots EV-k3f)

/** What a learner likes doing most, for team forming (migration 0300). */
export const HACKATHON_STRENGTHS = ['build', 'code', 'design', 'present'] as const;
export type HackathonStrength = (typeof HACKATHON_STRENGTHS)[number];

export const hackathon = block({
  id: 'hackathon',
  version: 1,
  role: 'entry',
  about:
    "A hackathon: the organiser's brief and a hand-in window inside the event's dates. Learners pick what they like doing most (build, code, design or present) and their teacher forms balanced teams inside the class, never across schools. A team hands in its project (photos, code, notes) through the submission kit inside the window, and judges see the hand-ins. The organiser makes demo slots; teachers book one for each of their teams.",
  screens: ['hackathon (organiser, teacher, learner)', 'hand in', 'demo slots'],
  uses: ['organiser', 'judge'],
  children: true,
  feeds: [],
  records: [
    'the brief and hand-in window',
    "each learner's strength",
    "each team's hand-ins",
    'demo slots and the team in each'
  ],
  module: 'event_hackathon',
  requires: ['registration'],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(hackathon);

// --- New blocks (EV-58), seventh set: merchandise and donations (EV-k3g; EV-42 money rules)

export const merchandise = block({
  id: 'merchandise',
  version: 1,
  role: 'event_day',
  about:
    "Merchandise: the organiser's items (a T-shirt, a kit), each with a price, an optional stock and optional sizes. Signed-in adults buy in the app and pay by card through the shop service; orders are collected at the desk, so no address is asked for. Money goes where paid tickets' money goes, and only once the payments legal switch is on.",
  screens: ['shop (organiser, adult)', 'orders to collect (desk)'],
  uses: ['organiser', 'desk'],
  children: false,
  feeds: [],
  records: [
    'the items, prices and stock',
    "each adult's orders and payments",
    'what was collected'
  ],
  module: 'event_merch',
  requires: [],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(merchandise);

export const donations = block({
  id: 'donations',
  version: 1,
  role: 'event_day',
  about:
    'Donations: the organiser says what the money is for, and a signed-in adult gives R10 to R10 000, on its own or with merchandise, paid by card through the shop service. Only once the payments legal switch is on.',
  screens: ['give (adult)', 'totals (organiser)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ['what donations are for', "each adult's gifts"],
  module: 'event_donations',
  requires: [],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(donations);

// --- New blocks (EV-58), eighth set: sponsor packages (EV-k3h; behind the sponsors switch, CPT-7)

export const sponsorPackages = block({
  id: 'sponsor_packages',
  version: 1,
  role: 'event_day',
  about:
    "Sponsor packages for an official event: the organiser groups sponsors from the back office's list (each checked against the sponsor rules) into packages such as Gold or Friend, with what a sponsor gets, how many it takes and an asking price only the organiser sees. The event's pages show each package with its sponsors. Sponsorships are agreed outside the app, and sponsors never see who entered.",
  screens: ['sponsors (organiser, everyone)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ['the packages', 'which sponsor is in which package'],
  module: 'event_sponsor_packages',
  requires: [],
  excludes: [],
  settings: z.object({}).strict()
});

LIBRARY.push(sponsorPackages);

// --- New blocks (EV-58), ninth set: science fair blocks (EV-86), first medal bands (EV-SF-a)

/** The medal bands an event can use, highest first (EV-87; the database checks the same). */
export const MEDAL_BANDS = ['gold', 'silver', 'bronze', 'commended'] as const;
export type MedalBand = (typeof MEDAL_BANDS)[number];
/** The bands an organiser starts with: each from its lowest percentage of the most a mark can be. */
export const DEFAULT_MEDAL_BANDS: { kind: MedalBand; min: number }[] = [
  { kind: 'gold', min: 80 },
  { kind: 'silver', min: 70 },
  { kind: 'bronze', min: 60 },
  { kind: 'commended', min: 50 }
];

export const medalBandsSettings = z
  .object({
    bands: z
      .array(z.object({ kind: z.enum(MEDAL_BANDS), min: z.number().int().min(1).max(100) }))
      .min(1)
      .max(4)
      .refine((b) => unique(b.map((x) => x.kind)), 'each band once')
      .refine(
        (b) => b.every((x, i) => i === 0 || x.min < (b[i - 1]?.min ?? 101)),
        'each band starts lower than the one before'
      ),
    bands_only: z.boolean()
  })
  .strict();

export const medalBands = block({
  id: 'medal_bands',
  version: 1,
  role: 'results',
  about:
    'Medal bands on the final mark: gold, silver, bronze and highly commended, each from a percentage the organiser sets (80, 70, 60 and 50 to start). Each project gets its band on the results, shown with the mark and place or as bands only.',
  screens: ['medal bands (organiser)', 'results with bands (everyone)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: ["the event's bands", 'whether results show bands only'],
  module: 'event_medal_bands',
  requires: ['registration'],
  excludes: [],
  settings: medalBandsSettings,
  examples: { bands: DEFAULT_MEDAL_BANDS }
});

LIBRARY.push(medalBands);

// --- Science fair blocks (EV-86), second: the project judging rubric (EV-SF-b1)

/**
 * The project rubric template (EV-88): six weighted criteria, each scored 0 to 10, the weights
 * adding up to 100. Words live in content/i18n as comp_rub_c_<key>; the organiser can edit
 * criteria and weights. Reviewed with the Science fair starter (docs/test-plan.md).
 */
export const PROJECT_RUBRIC = [
  { key: 'introduction', max_points: 10, weight: 10 },
  { key: 'method', max_points: 10, weight: 20 },
  { key: 'results', max_points: 10, weight: 25 },
  { key: 'conclusion', max_points: 10, weight: 15 },
  { key: 'originality', max_points: 10, weight: 15 },
  { key: 'communication', max_points: 10, weight: 15 }
] as const;

/** How a project's final mark is worked out: the judges' average, or the head judge's mark. */
export const RUBRIC_MODES = ['average', 'moderated'] as const;
export type RubricMode = (typeof RUBRIC_MODES)[number];

export const projectRubricSettings = z
  .object({
    criteria: z
      .array(
        z.object({
          name: z.string().trim().min(2).max(60),
          max_points: z.number().int().min(1).max(EXHIBITION_LIMITS.maxPoints),
          weight: z.number().int().min(1).max(100)
        })
      )
      .min(1)
      .max(EXHIBITION_LIMITS.criteria)
      .refine((c) => unique(c.map((x) => x.name.toLowerCase())), 'each criterion once'),
    mode: z.enum(RUBRIC_MODES)
  })
  .strict();

export const projectRubric = block({
  id: 'project_rubric',
  version: 1,
  role: 'scoring',
  about:
    "A project judging rubric for the exhibition: weighted criteria (the template's six, or the organiser's own), several judges per project, and the final mark as the judges' weighted average or the head judge's moderated mark. The head judge locks the results; medal bands read the final mark.",
  screens: ['rubric and weights (organiser)', 'moderate and lock (head judge)'],
  uses: ['organiser', 'judge'],
  children: false,
  feeds: [],
  records: [
    "each criterion's weight",
    "the head judge's moderated marks",
    'when results were locked'
  ],
  module: 'event_project_rubric',
  requires: ['exhibition'],
  excludes: [],
  refines: 'exhibition',
  settings: projectRubricSettings,
  examples: {
    criteria: PROJECT_RUBRIC.map((c) => ({
      name: c.key,
      max_points: c.max_points,
      weight: c.weight
    })),
    mode: 'average'
  }
});

LIBRARY.push(projectRubric);

// --- Science fair blocks (EV-86), third: the document checklist (EV-SF-c1)

/** The listed documents a project can be asked to bring (EV-89; the database checks the same). */
export const DOCUMENT_KINDS = [
  'journal',
  'research_plan',
  'report',
  'abstract',
  'plagiarism',
  'permission',
  'ethics'
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
/** The checklist an organiser starts with: permission letters and ethics only where needed. */
export const DEFAULT_DOCUMENTS: { kind: DocumentKind; where_needed: boolean }[] =
  DOCUMENT_KINDS.map((kind) => ({
    kind,
    where_needed: kind === 'permission' || kind === 'ethics'
  }));
/** The most documents on one checklist, and an own document's name length. */
export const DOCUMENT_LIMITS = { documents: 12, nameMin: 2, nameMax: 60 } as const;
/** How a document is ticked at project approval. */
export const DOCUMENT_STATES = ['present', 'missing', 'not_needed'] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export const documentChecklistSettings = z
  .object({
    documents: z
      .array(
        z
          .object({
            // A listed kind, or the organiser's own name: one of the two.
            kind: z.enum(DOCUMENT_KINDS).optional(),
            name: z
              .string()
              .trim()
              .min(DOCUMENT_LIMITS.nameMin)
              .max(DOCUMENT_LIMITS.nameMax)
              .optional(),
            where_needed: z.boolean()
          })
          .strict()
      )
      .max(DOCUMENT_LIMITS.documents)
      .refine(
        (d) => d.every((x) => (x.kind === undefined) !== (x.name === undefined)),
        'a kind or a name'
      )
      .refine(
        (d) => unique(d.map((x) => x.kind ?? `own:${(x.name ?? '').toLowerCase()}`)),
        'each document once'
      )
  })
  .strict();

export const documentChecklist = block({
  id: 'document_checklist',
  version: 1,
  role: 'event_day',
  about:
    "A document checklist for the exhibition: the documents each project brings (journal, research plan, report, abstract of at most 250 words, plagiarism declaration, permission letters and ethics clearance where needed, or the organiser's own), each ticked present, missing or not needed at project approval; judges see the ticks.",
  screens: ['documents to bring (organiser)', 'ticks at project approval (organiser and judges)'],
  uses: ['organiser', 'judge'],
  children: false,
  feeds: [],
  records: ["the event's documents", "each project's ticks, with who ticked and when"],
  module: 'event_document_checklist',
  requires: ['exhibition'],
  excludes: [],
  settings: documentChecklistSettings,
  examples: { documents: DEFAULT_DOCUMENTS }
});

LIBRARY.push(documentChecklist);

// --- Science fair blocks (EV-86), fourth: levels that feed the next one (EV-SF-d1)

/** The most projects per category the next round takes with a top-N rule (EV-90). */
export const NEXT_ROUND_LIMITS = { topMin: 1, topMax: 20 } as const;
// --- Science fair blocks (EV-86), fifth: the table plan (EV-SF-e)

/** The table plan's limits (EV-91; the database checks the same). */
export const TABLE_PLAN_LIMITS = {
  halls: 10,
  rows: 26,
  tablesPerRow: 60,
  hallName: 40,
  widthCm: { min: 30, max: 500, default: 150 },
  depthCm: { min: 30, max: 300, default: 80 },
  projectsPerCategory: 999
} as const;
/** A category's code in a project ID: 2 to 5 capital letters (ENG). */
export const CATEGORY_CODE = /^[A-Z]{2,5}$/;
/** A project's ID: its category's code and its number there, ENG-012. */
export const projectCode = (category: string, seq: number) =>
  `${category}-${String(seq).padStart(3, '0')}`;
/** A row's name: one or two letters, A to Z then AA, AB… */
export const rowLabel = (i: number): string =>
  i < 26 ? String.fromCharCode(65 + i) : rowLabel(Math.floor(i / 26) - 1) + rowLabel(i % 26);

const tableRow = z
  .object({
    label: z.string().regex(/^[A-Z]{1,2}$/),
    tables: z.number().int().min(1).max(TABLE_PLAN_LIMITS.tablesPerRow),
    width_cm: z
      .number()
      .int()
      .min(TABLE_PLAN_LIMITS.widthCm.min)
      .max(TABLE_PLAN_LIMITS.widthCm.max)
      .optional(),
    depth_cm: z
      .number()
      .int()
      .min(TABLE_PLAN_LIMITS.depthCm.min)
      .max(TABLE_PLAN_LIMITS.depthCm.max)
      .optional()
  })
  .strict();

/** The most project categories a table plan lists, and sub-categories in one (EV-93). */
export const PROJECT_CATEGORY_LIMITS = { categories: 20, subs: 12, name: 60 } as const;

const projectCategory = z
  .object({
    code: z.string().regex(CATEGORY_CODE),
    name: z.string().trim().min(2).max(PROJECT_CATEGORY_LIMITS.name),
    subs: z
      .array(z.string().trim().min(2).max(PROJECT_CATEGORY_LIMITS.name))
      .max(PROJECT_CATEGORY_LIMITS.subs)
      .refine((x) => unique(x.map((n) => n.toLowerCase())), 'each sub-category once')
  })
  .strict();

/**
 * The project categories a science fair starts with (EV-93): 13, each with its code for project
 * IDs (ENG-012) and its sub-categories, all editable by the organiser. Our own list, named after
 * no other organisation's expo. Reviewed with the Science fair template (docs/test-plan.md).
 */
export const PROJECT_CATEGORIES: z.infer<typeof projectCategory>[] = [
  { code: 'BIO', name: 'Biology', subs: ['Plants', 'Animals', 'Micro-organisms'] },
  { code: 'CHE', name: 'Chemistry', subs: ['Materials', 'Reactions', 'Kitchen chemistry'] },
  { code: 'PHY', name: 'Physics', subs: ['Forces and motion', 'Light and sound', 'Electricity'] },
  {
    code: 'ENV',
    name: 'Earth and environment',
    subs: ['Water', 'Weather and climate', 'Waste and recycling']
  },
  { code: 'NRG', name: 'Energy', subs: ['Solar and wind', 'Saving energy', 'Storing energy'] },
  { code: 'AGR', name: 'Agriculture and food', subs: ['Growing food', 'Soil', 'Food science'] },
  { code: 'HLT', name: 'Health', subs: ['Hygiene', 'Nutrition', 'Fitness'] },
  {
    code: 'ENG',
    name: 'Engineering',
    subs: ['Structures', 'Machines and mechanisms', 'Design for people']
  },
  { code: 'ROB', name: 'Robotics and electronics', subs: ['Robots', 'Sensors', 'Circuits'] },
  {
    code: 'CSC',
    name: 'Computer science',
    subs: ['Apps and games', 'Data', 'Artificial intelligence']
  },
  {
    code: 'MAT',
    name: 'Mathematics',
    subs: ['Patterns and number', 'Shape and space', 'Statistics']
  },
  {
    code: 'SPC',
    name: 'Space and astronomy',
    subs: ['The night sky', 'Rockets', 'The solar system']
  },
  { code: 'SOC', name: 'Social sciences', subs: ['People and behaviour', 'Communities', 'History'] }
];

export const tablePlanSettings = z
  .object({
    /** The event's project categories (EV-93); none, and the organiser types category codes. */
    categories: z
      .array(projectCategory)
      .max(PROJECT_CATEGORY_LIMITS.categories)
      .refine((c) => unique(c.map((x) => x.code)), 'each category code once')
      .refine((c) => unique(c.map((x) => x.name.toLowerCase())), 'each category name once'),
    halls: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(TABLE_PLAN_LIMITS.hallName),
            rows: z
              .array(tableRow)
              .min(1)
              .max(TABLE_PLAN_LIMITS.rows)
              .refine((r) => unique(r.map((x) => x.label)), 'each row once')
          })
          .strict()
      )
      .max(TABLE_PLAN_LIMITS.halls)
      .refine((h) => unique(h.map((x) => x.name.toLowerCase())), 'each hall once')
  })
  .strict();

export const tablePlan = block({
  id: 'table_plan',
  version: 1,
  role: 'event_day',
  about:
    'A table plan for the exhibition: each project gets a project ID by category (ENG-012) and a table; the organiser lays out halls, rows and tables (150 × 80 cm unless changed) and places projects by hand or lets the app place them by category; the table and hall show on passes, the big screen and My event.',
  screens: ['halls, rows and tables (organiser)', 'categories and places (organiser)'],
  uses: ['organiser', 'big_screen'],
  children: false,
  feeds: [],
  records: ["the event's halls and tables", "each project's category, number and table"],
  module: 'event_table_plan',
  requires: ['exhibition'],
  excludes: [],
  settings: tablePlanSettings,
  examples: {
    categories: PROJECT_CATEGORIES,
    halls: [{ name: 'Main hall', rows: [{ label: 'A', tables: 10 }] }]
  }
});

LIBRARY.push(tablePlan);

// --- Science fair blocks (EV-86), sixth: the judging-hall rule (EV-SF-f)

/** At most this many judging times, each at most this many hours (EV-92). */
export const HALL_RULE_LIMITS = { times: 20, hours: 12 } as const;

export const hallRuleSettings = z
  .object({
    // Judging times as minutes from the start of the day; the organiser sets the real times.
    times: z
      .array(
        z
          .object({
            from: z.number().int().min(0).max(1439),
            to: z.number().int().min(1).max(1440)
          })
          .strict()
          .refine(
            (x) => x.to > x.from && x.to - x.from <= HALL_RULE_LIMITS.hours * 60,
            'ends after it starts, within 12 hours'
          )
      )
      .max(HALL_RULE_LIMITS.times)
  })
  .strict();

export const hallRule = block({
  id: 'hall_rule',
  version: 1,
  role: 'event_day',
  about:
    'A judging-hall rule: judging times marked learners and judges only, for one hall or every hall; passes for teachers, parents and visitors show the hall closed, and check-in at that hall is refused for them.',
  screens: ['judging times (organiser)', 'hall closed (passes and desk)'],
  uses: ['organiser', 'desk'],
  children: false,
  feeds: [],
  records: ["the event's judging times"],
  module: 'event_hall_rule',
  requires: ['exhibition'],
  excludes: [],
  settings: hallRuleSettings,
  examples: { times: [{ from: 540, to: 720 }] }
});

LIBRARY.push(hallRule);

/** Is the pass, of this kind and with these roles, closed out of a learners-and-judges hall? */
export const closedOut = (kind: string, roles: readonly string[] | null) =>
  kind === 'ticket' ||
  (kind === 'staff' && roles !== null && !roles.includes('judge') && !roles.includes('organiser'));

/**
 * Who goes through to the next round (EV-90; migration 0436 checks the same): every project at
 * or above a medal band, or the top N per category, from the earlier round's final marks.
 */
export const nextRoundRule = z.discriminatedUnion('by', [
  z.object({ by: z.literal('band'), band: z.enum(MEDAL_BANDS) }).strict(),
  z
    .object({
      by: z.literal('top'),
      n: z.number().int().min(NEXT_ROUND_LIMITS.topMin).max(NEXT_ROUND_LIMITS.topMax)
    })
    .strict()
]);
export type NextRoundRule = z.infer<typeof nextRoundRule>;

/** The block's settings in the builder: the rule's parts (the band used with by band, N with top). */
export const nextRoundSettings = z
  .object({
    by: z.enum(['band', 'top']),
    band: z.enum(MEDAL_BANDS),
    n: z.number().int().min(NEXT_ROUND_LIMITS.topMin).max(NEXT_ROUND_LIMITS.topMax)
  })
  .strict();

/**
 * Whether a project goes through by the rule: its band at or above the rule's band, or its place
 * within its category at most N (as the database chooses them).
 */
export function goesThrough(
  rule: NextRoundRule,
  project: { band: MedalBand | null; place: number | null }
): boolean {
  if (rule.by === 'band') {
    return (
      project.band !== null && MEDAL_BANDS.indexOf(project.band) <= MEDAL_BANDS.indexOf(rule.band)
    );
  }
  return project.place !== null && project.place <= rule.n;
}

export const nextRound = block({
  id: 'next_round',
  version: 1,
  role: 'results',
  about:
    "Levels that feed the next one: the event is a round of a series (school, district, regional). The earlier round's organiser gives a one-time code; the next round's organiser links with it, chooses who goes through (every project at or above a medal band, or the top N per category) and invites them; each class's teacher accepts, which enters the same team and project.",
  screens: ['rounds (organisers of both rounds)', 'next-round invitations (teachers)'],
  uses: ['organiser'],
  children: false,
  feeds: [],
  records: [
    'the link between the rounds, with who made and used the code',
    'the rule',
    "each invitation: the project's name, category, band and place, and the teacher's answer"
  ],
  module: 'event_next_round',
  requires: ['exhibition'],
  excludes: [],
  settings: nextRoundSettings,
  examples: { by: 'band', band: 'silver', n: 3 }
});

LIBRARY.push(nextRound);

/**
 * How each listed document is handed in before the event (EV-SF-c2; migration 0435 checks the
 * same): photos of its pages, the abstract typed in, the plagiarism declaration ticked in the app,
 * or shown on the day only (permission letters and ethics clearance carry adults' names and
 * signatures, so they are never uploaded). The organiser's own documents are photographed.
 */
export type DocumentHandIn = 'pages' | 'text' | 'declaration' | 'on_the_day';
export const DOCUMENT_HAND_IN: Record<DocumentKind, DocumentHandIn> = {
  journal: 'pages',
  research_plan: 'pages',
  report: 'pages',
  abstract: 'text',
  plagiarism: 'declaration',
  permission: 'on_the_day',
  ethics: 'on_the_day'
};
/** A hand-in's limits: pages per document, and the abstract's words and letters. */
export const DOCUMENT_HAND_IN_LIMITS = { pages: 12, words: 250, letters: 2000 } as const;
/** How a document is handed in: the listed kind's way, or pages for the organiser's own. */
export const documentHandIn = (kind: DocumentKind | null): DocumentHandIn =>
  kind ? DOCUMENT_HAND_IN[kind] : 'pages';
/** The words in a text, counted as the database counts them (runs of non-space letters). */
export const wordCount = (text: string): number => {
  const s = text.trim();
  return s === '' ? 0 : s.split(/\s+/).length;
};

/**
 * A project's final mark as a percentage (EV-88), as the database works it out: with every
 * criterion weighted, the judges' average per criterion as a share of its points times its weight,
 * added up over the weights; otherwise the plain mark over the most it can be. Null when no judge
 * has scored.
 */
export function rubricPercent(
  criteria: readonly { id: string; max_points: number; weight: number | null }[],
  scores: readonly Record<string, number>[]
): number | null {
  if (criteria.length === 0 || !scores.some((s) => Object.keys(s).length > 0)) return null;
  const avg = (id: string) => {
    const got = scores.map((s) => s[id]).filter((n): n is number => typeof n === 'number');
    return got.length ? got.reduce((a, b) => a + b, 0) / got.length : 0;
  };
  const weighted = criteria.every((c) => c.weight !== null);
  if (weighted) {
    const total = criteria.reduce((a, c) => a + (c.weight ?? 0), 0);
    const got = criteria.reduce((a, c) => a + (avg(c.id) / c.max_points) * (c.weight ?? 0), 0);
    return Math.round((got * 10000) / total) / 100;
  }
  const max = criteria.reduce((a, c) => a + c.max_points, 0);
  const got = criteria.reduce((a, c) => a + avg(c.id), 0);
  return max > 0 ? Math.round((got * 10000) / max) / 100 : null;
}

// --- Voice announcements (EV-94, EV-VA-a; migration 0459) -----------------------------------------

/** The moments the big screen calls a team (EV-94). */
export const VOICE_MOMENTS = ['on_deck', 'next'] as const;
export type VoiceMoment = (typeof VOICE_MOMENTS)[number];

export const voiceAnnouncements = block({
  id: 'voice_announcements',
  version: 1,
  role: 'event_day',
  about:
    'Voice announcements: the big screen reads the live queue aloud ("Rhino Rangers to Table 3, you\'re on deck."), with reviewed phrase clips where the words match and the screen\'s own voice otherwise, once someone at the screen turns Sound on. The organiser mutes it or chooses the moments (on deck, next), and writes or picks programme announcements said at a set time or by a tap; only moderated nicknames are spoken.',
  screens: ['call-outs (organiser)', 'announcements (organiser)', 'big screen'],
  uses: ['organiser', 'big_screen'],
  children: false,
  feeds: [],
  records: ["the event's call-out settings", "the organiser's announcements"],
  module: 'event_voice',
  requires: ['registration'],
  excludes: [],
  settings: z
    .object({
      muted: z.boolean(),
      moments: z.array(z.enum(VOICE_MOMENTS)).max(VOICE_MOMENTS.length)
    })
    .strict(),
  examples: { muted: false, moments: ['on_deck', 'next'] }
});

LIBRARY.push(voiceAnnouncements);
