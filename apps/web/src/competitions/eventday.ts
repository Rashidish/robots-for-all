// Competitions CPT-4b (docs/specs/competitions.md CP-14 to CP-19): event day helpers for the
// event page (check-in, inspection, schedule) and the big screen (now, next, on deck, timer).
// The database checks every rule; this only arranges what it sends.
import type { InspectionItem } from '../../../../packages/events/src/blocks';
import type { BoardSettings, PracticeSettings } from '../../../../packages/events/src/eventday';

export interface Slot {
  arena: number;
  slot: number;
  starts_at: string;
  kind: 'run' | 'break';
  run: number | null;
  /** The team's name on the display; the team's id on the event page. */
  team: string | null;
}
/** One scored run as the big screen shows it (EV-BS3, migration 0317). */
export interface ScreenRun {
  team: string | null;
  run: number;
  arena: number | null;
  slot: number | null;
  time_ms: number | null;
  penalties: number;
  did_not_finish: boolean;
  /** A mission sheet's points, computed by the database from the referee's counts. */
  points: number | null;
  /** The sheet's counted items (Rhinos found 2 of 3); null when the run has no sheet. */
  items: { label: string; count: number; max: number }[] | null;
  at: string;
}
/** A special award once results are confirmed (EV-BS3): a listed kind, or the organiser's own. */
export interface SpecialAward {
  kind: string;
  name: string | null;
  team: string;
}
export interface Display {
  name: string;
  format: string;
  tables: number;
  cycle_seconds: number;
  confirmed: boolean;
  slots: Slot[];
  /** EV-BS3: where the event runs (the hall) and the day it is part of; null when not named. */
  venue?: string | null;
  day_name?: string | null;
  /** EV-BS3: each table's last scored run, and the last run across the event. */
  tables_last?: ScreenRun[];
  last_run?: ScreenRun | null;
  special_awards?: SpecialAward[];
}
export interface EventTeam {
  id: string;
  name: string;
  class: string | null;
  walk_in: boolean;
  members: string[];
  checked_in: 'here' | 'late' | 'absent' | null;
  inspection: 'passed' | 'fix' | 'failed' | null;
  checks: Record<string, boolean | number> | null;
  reason: string | null;
  /** How many times the robot has been inspected (EV-14). */
  attempt?: number;
  /** An approved guest team (EV-f part 3b): its school; members' names stay encrypted. */
  guest?: boolean;
  school?: string | null;
}

/** Where a team comes from, for its row and badge: walk-in, guest team (with school) or class. */
export function teamFrom(
  x: Pick<EventTeam, 'class' | 'walk_in' | 'guest' | 'school'>,
  words: { walkIn: string; guest: string }
): string {
  if (x.walk_in) return words.walkIn;
  if (x.guest) return [words.guest, x.school].filter(Boolean).join(', ');
  return x.class ?? '';
}

/** The template's event-day rules (EV-13 to EV-16, migration 0108); null when it has none. */
export interface EventRules {
  inspection: { items: InspectionItem[]; attempts: number } | null;
  accreditation: { roles: string[]; per_page: number; show_team: boolean } | null;
  practice: PracticeSettings | null;
  boards: BoardSettings | null;
  qualifying: { rounds: number } | null;
}
export interface EventDay {
  id: string;
  name: string;
  format: string;
  walk_ins: boolean;
  tables: number;
  cycle_seconds: number;
  organiser: boolean;
  items: string[];
  rules?: EventRules;
  teams: EventTeam[];
  schedule: Slot[];
}

/** The QR on a team's printed card, and reading it back (CP-14). */
export const teamQr = (id: string) => `rfa-team:${id}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function teamFromQr(text: string): string | null {
  const id = text.trim().replace(/^rfa-team:/, '');
  return UUID.test(id) ? id : null;
}

/** What a table shows (CP-17): the run under way, the next and the one after (on deck). */
export interface TableNow {
  arena: number;
  now: Slot | null;
  next: Slot | null;
  onDeck: Slot | null;
  /** Seconds left in the current slot (or until the first one starts). */
  secondsLeft: number;
}
export function tableNow(
  slots: readonly Slot[],
  arena: number,
  cycle: number,
  at: number
): TableNow {
  const mine = slots
    .filter((s) => s.arena === arena)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const i = mine.findIndex((s) => Date.parse(s.starts_at) + cycle * 1000 > at);
  if (i < 0) return { arena, now: null, next: null, onDeck: null, secondsLeft: 0 };
  const first = mine[i] ?? null;
  const started = first !== null && Date.parse(first.starts_at) <= at;
  const [now, next, onDeck] = started
    ? [first, mine[i + 1] ?? null, mine[i + 2] ?? null]
    : [null, first, mine[i + 1] ?? null];
  const end = first ? Date.parse(first.starts_at) + (started ? cycle * 1000 : 0) : at;
  return { arena, now, next, onDeck, secondsLeft: Math.max(0, Math.round((end - at) / 1000)) };
}

/** The tables used in a schedule, in order. */
export const arenas = (slots: readonly Slot[]): number[] =>
  [...new Set(slots.map((s) => s.arena))].sort((a, b) => a - b);

/** Minutes and seconds, as on the big screen's timer. */
export const mmss = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A time of day in South Africa (the schedule is printed and shown in venue time). */
export const venueTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Johannesburg'
  });

/** A day in South Africa, such as "Thursday 24 December" (EV-82's day-before notice). */
export const venueDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Johannesburg'
  });

/** Counts for the event page's header: here, late, absent, not yet; passed inspection. */
export function counts(teams: readonly EventTeam[]) {
  return {
    here: teams.filter((x) => x.checked_in === 'here').length,
    late: teams.filter((x) => x.checked_in === 'late').length,
    absent: teams.filter((x) => x.checked_in === 'absent').length,
    waiting: teams.filter((x) => x.checked_in === null).length,
    passed: teams.filter((x) => x.inspection === 'passed').length
  };
}

// The last state seen, kept on the phone or screen for a venue without internet (CP-19).
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const DISPLAY_STORE = 'rfa-event-display-v1';
export const EVENT_STORE = 'rfa-event-day-v1';
export const RESULTS_STORE = 'rfa-event-results-v1';

/** The qualifying ranking and knockout, worked out by the database (migration 0109). */
export interface EventResults {
  qualifying: { rounds: number; rank_by: string } | null;
  knockout: { advance: number; third_place: boolean } | null;
  /** May the viewer record knockout heats (head judge or organiser on event day)? */
  records: boolean;
  ranking: {
    team: string;
    name: string | null;
    rounds: (number | null)[];
    penalties: number;
    value: number;
    place: number;
    decided_by: string | null;
    /** The team's category (migration 0119): places start at 1 within each. */
    category?: string;
  }[];
  heats: KnockoutRow[];
}
export interface KnockoutRow {
  /** 16, 8, 4 or 2 teams in the stage; 3 is the third-place match. */
  stage: number;
  slot: number;
  a: string | null;
  b: string | null;
  a_name: string | null;
  b_name: string | null;
  score_a: number | null;
  score_b: number | null;
  replay_a: number | null;
  replay_b: number | null;
  winner: string | null;
  decided_by: 'score' | 'replay' | 'rank' | null;
  /** The category this knockout is in (migration 0119); '' when the event has none. */
  category?: string;
}

/**
 * Rows grouped by category, in the order the database gives them (each category's ranking or
 * knockout on its own, EV-11). One group when the event has a single category.
 */
export function byCategory<T extends { category?: string }>(
  rows: readonly T[]
): { category: string; rows: T[] }[] {
  const out: { category: string; rows: T[] }[] = [];
  for (const r of rows) {
    const c = r.category ?? '';
    const g = out.find((x) => x.category === c);
    if (g) g.rows.push(r);
    else out.push({ category: c, rows: [r] });
  }
  return out;
}

/** What a heat waits for: its teams, its scores, a replay after a tie, or nothing (decided). */
export function heatNeeds(h: KnockoutRow): 'teams' | 'scores' | 'replay' | null {
  if (!h.a || !h.b) return 'teams';
  if (h.score_a === null || h.score_b === null) return 'scores';
  if (!h.winner) return 'replay';
  return null;
}
export function keep<T>(store: Store | undefined, key: string, id: string, value: T): void {
  try {
    const all = JSON.parse(store?.getItem(key) ?? '{}') as Record<string, { at: number; value: T }>;
    // Keep the eight most recent events only (the one just kept first): the All events view
    // shows up to eight at once (big screen CI §2a).
    const recent = [
      [id, { at: Date.now(), value }] as const,
      ...Object.entries(all)
        .filter(([k]) => k !== id)
        .sort((a, b) => b[1].at - a[1].at)
    ].slice(0, 8);
    store?.setItem(key, JSON.stringify(Object.fromEntries(recent)));
  } catch {
    // A full or blocked store: the page still works while online.
  }
}
export function kept<T>(
  store: Store | undefined,
  key: string,
  id: string
): { at: number; value: T } | null {
  try {
    const all = JSON.parse(store?.getItem(key) ?? '{}') as Record<string, { at: number; value: T }>;
    return all[id] ?? null;
  } catch {
    return null;
  }
}

/** Every badge role (packages/events BADGE_ROLES; kept here so pages don't load the schemas). */
export const ROLES = [
  'participant',
  'coach',
  'referee',
  'judge',
  'organiser',
  'volunteer'
] as const;

/** A badge to print (EV-13): the role and, for participants and coaches, the team. */
export interface Badge {
  role: string;
  team: string | null;
  /** A participant's nickname (never a surname); empty for a name written by hand. */
  name: string;
}

/**
 * The badges for an event: one per participant (with their nickname) and one per coach (per
 * team present), and `spare` blank badges for each other role. Absent teams get none.
 */
export function badgesFor(
  teams: readonly EventTeam[],
  roles: readonly string[],
  showTeam: boolean,
  spare = 4
): Badge[] {
  const here = teams.filter((x) => x.checked_in !== 'absent');
  const out: Badge[] = [];
  for (const role of roles) {
    if (role === 'participant')
      for (const x of here)
        for (const m of x.members.length ? x.members : [''])
          out.push({ role, team: showTeam ? x.name : null, name: m });
    else if (role === 'coach')
      for (const x of here) out.push({ role, team: showTeam ? x.name : null, name: '' });
    else for (let i = 0; i < spare; i++) out.push({ role, team: null, name: '' });
  }
  return out;
}

/** A number from the competition's id, so every phone draws the same pairs. */
export const eventSeed = (id: string): number =>
  Number.parseInt(id.replaceAll('-', '').slice(8, 16), 16) || 1;
