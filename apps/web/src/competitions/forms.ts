// Competitions CPT-1 (docs/specs/competitions.md CP-1, CP-2, §2, §3): the set-up form and the
// list, shaped for the database (migration 0047), which checks every rule itself.

import { hasCardNumber } from '../security/card-number';

export const FORMATS = [
  'sim_challenge',
  'season_run',
  'maze_day',
  'robot_timed',
  'robot_showcase',
  'robot_match',
  'robot_missions',
  'tryit_round',
  'build_remote'
] as const;
export type Format = (typeof FORMATS)[number];

/**
 * Real-robot formats (CPT-4, CPT-4c): teams, judges or referees; no world. A remote build
 * challenge (SUB-4d) is judged like a showcase from its hand-ins, but has no event day.
 */
export const isRobot = (f: string): boolean =>
  f === 'robot_timed' ||
  f === 'robot_showcase' ||
  f === 'robot_match' ||
  f === 'robot_missions' ||
  f === 'build_remote';

/** Real-robot formats run on an event day at a venue (CPT-4b); not a remote build. */
export const hasEventDay = (f: string): boolean => isRobot(f) && f !== 'build_remote';

/** Simulator formats run on a world or course (or a season), so they need one chosen. */
export const needsWorld = (f: Format): boolean =>
  f === 'sim_challenge' || f === 'season_run' || f === 'maze_day';

/** A Try it round (machines TI-14): one Try it challenge and one target, no world. */
export const isTryIt = (f: string): boolean => f === 'tryit_round';

/** Formats where each entrant has a number of tries. */
export const hasAttempts = (f: Format): boolean => needsWorld(f) || isTryIt(f);

export const BRACKETS = ['R-3', '4-6', '7-9', 'adults', 'teachers', 'no_fee'] as const;
export type Bracket = (typeof BRACKETS)[number];

export const ENTRY = ['own', 'invited', 'open'] as const;
export type Entry = (typeof ENTRY)[number];

export const VISIBILITY = ['entrants', 'organisation', 'invited', 'users', 'public'] as const;
export type Visibility = (typeof VISIBILITY)[number];

/** Showing to all users or the public needs a verified school or club (the database agrees). */
export const needsVerified = (v: Visibility): boolean => v === 'users' || v === 'public';

/** i18n key part for a bracket ("4-6" → "comp_bracket_four", …). */
export const BRACKET_KEY: Record<Bracket, string> = {
  'R-3': 'comp_bracket_r',
  '4-6': 'comp_bracket_four',
  '7-9': 'comp_bracket_seven',
  adults: 'comp_bracket_adults',
  teachers: 'comp_bracket_teachers',
  no_fee: 'comp_bracket_nofee'
};

export interface CompetitionForm {
  id: string | null;
  /** "org:<uuid>" for a school or club, "class:<uuid>" for one of my classes. */
  organiser: string;
  name: string;
  description: string;
  format: Format;
  world: string;
  brackets: Bracket[];
  /** datetime-local values (the phone's own time zone). */
  opens: string;
  closes: string;
  teamMin: number;
  teamMax: number;
  entry: Entry;
  visibility: Visibility;
  /** Tries each entrant may make (simulator formats, CPT-2). */
  attempts: number;
  /** A Try it round's challenge and target (TI-c2d2); '' until chosen. */
  challenge: string;
  target: string;
}

export const emptyForm = (organiser = ''): CompetitionForm => ({
  id: null,
  organiser,
  name: '',
  description: '',
  format: 'sim_challenge',
  world: '',
  brackets: ['4-6'],
  opens: '',
  closes: '',
  teamMin: 1,
  teamMax: 3,
  entry: 'own',
  visibility: 'entrants',
  attempts: 5,
  challenge: '',
  target: ''
});

/** The label keys of what is wrong with the form (empty when it can be sent). */
export function formProblems(f: CompetitionForm, organiserVerified: boolean): string[] {
  const out: string[] = [];
  if (!/^(org|class):[0-9a-f-]{36}$/.test(f.organiser)) out.push('comp_problem_organiser');
  const name = f.name.trim();
  if (name.length < 3 || name.length > 80) out.push('comp_problem_name');
  if (f.description.trim().length > 600) out.push('comp_problem_description');
  if (hasCardNumber(f.description)) out.push('comp_problem_card_number');
  if (needsWorld(f.format) && !f.world) out.push('comp_problem_world');
  if (f.brackets.length === 0) out.push('comp_problem_brackets');
  const opens = Date.parse(f.opens);
  const closes = Date.parse(f.closes);
  if (Number.isNaN(opens) || Number.isNaN(closes) || opens >= closes)
    out.push('comp_problem_dates');
  else if (closes - opens > 366 * 86_400_000) out.push('comp_problem_long');
  if (f.teamMin < 1 || f.teamMax > 4 || f.teamMin > f.teamMax) out.push('comp_problem_team');
  if (needsVerified(f.visibility) && !organiserVerified) out.push('comp_problem_verified');
  if (f.entry === 'invited' && f.visibility === 'organisation') out.push('comp_problem_invited');
  if (isTryIt(f.format) && (!f.challenge || f.target === '' || !Number.isFinite(Number(f.target))))
    out.push('comp_problem_challenge');
  if (
    hasAttempts(f.format) &&
    !(Number.isInteger(f.attempts) && f.attempts >= 1 && f.attempts <= 20)
  )
    out.push('comp_problem_attempts');
  return out;
}

/** The arguments for save_competition. */
export function saveArgs(f: CompetitionForm): Record<string, unknown> {
  const [kind, id] = f.organiser.split(':');
  return {
    p_id: f.id,
    p_org: kind === 'org' ? id : null,
    p_class: kind === 'class' ? id : null,
    p_name: f.name.trim(),
    p_description: f.description.trim() || null,
    p_format: f.format,
    p_world: needsWorld(f.format) ? f.world : null,
    p_brackets: [...f.brackets],
    p_opens: new Date(f.opens).toISOString(),
    p_closes: new Date(f.closes).toISOString(),
    p_team_min: f.teamMin,
    p_team_max: f.teamMax,
    p_entry: f.entry,
    p_visibility: f.visibility
  };
}

/** A datetime-local value (local time, minutes) from an ISO time. */
export function localInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** One of my competitions back into the form, to change a draft. */
export function formFrom(c: MyCompetition): CompetitionForm {
  return {
    id: c.id,
    organiser: c.class_id ? `class:${c.class_id}` : `org:${c.organisation_id}`,
    name: c.name,
    description: c.description ?? '',
    format: c.format,
    world: c.world_id ?? '',
    brackets: c.brackets.filter((b): b is Bracket => (BRACKETS as readonly string[]).includes(b)),
    opens: localInput(c.opens_at),
    closes: localInput(c.closes_at),
    teamMin: c.team_min,
    teamMax: c.team_max,
    entry: c.entry,
    visibility: c.visibility,
    attempts: c.max_attempts ?? 5,
    challenge: '',
    target: ''
  };
}

/** The arguments for set_competition_challenge (a Try it round, TI-c2d2). */
export const challengeArgs = (id: string, f: CompetitionForm): Record<string, unknown> => ({
  p_id: id,
  p_challenge: f.challenge,
  p_target: Number(f.target)
});

/** A row of competitions_list (what anyone allowed to see it sees). */
export interface ListedCompetition {
  id: string;
  official: boolean;
  name: string;
  description: string | null;
  format: Format;
  world_id: string | null;
  brackets: string[];
  opens_at: string;
  closes_at: string;
  team_min: number;
  team_max: number;
  entry: Entry;
  visibility: Visibility;
  organiser: string;
  province: string | null;
  state: 'draft' | 'upcoming' | 'open' | 'closed' | 'cancelled';
  groups: number;
}

/** A row of my_competitions (organisers only). */
export interface MyCompetition {
  id: string;
  organisation_id: string;
  class_id: string | null;
  name: string;
  description: string | null;
  format: Format;
  world_id: string | null;
  brackets: string[];
  opens_at: string;
  closes_at: string;
  team_min: number;
  team_max: number;
  entry: Entry;
  visibility: Visibility;
  invite_code: string;
  status: 'draft' | 'open' | 'cancelled';
  needs_check: boolean;
  hidden_reason: string | null;
  /** CPT-2 (migration 0048). */
  max_attempts?: number;
  maze_number?: number;
}

/** Open and upcoming first (soonest closing first), then closed and cancelled. */
export function sortListed(list: ListedCompetition[]): ListedCompetition[] {
  const rank = { open: 0, upcoming: 1, draft: 2, closed: 3, cancelled: 4 } as const;
  return [...list].sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      (a.state === 'closed' || a.state === 'cancelled'
        ? b.closes_at.localeCompare(a.closes_at)
        : a.closes_at.localeCompare(b.closes_at))
  );
}

/** "ABCD EFGH": an invitation code is easier to read out in two halves. */
export const spacedInvite = (code: string): string => `${code.slice(0, 4)} ${code.slice(4)}`;

/** A code someone typed: spaces dropped, upper case; null unless it can be one. */
export function cleanInvite(input: string): string | null {
  const c = input.replace(/\s+/g, '').toUpperCase();
  return /^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/.test(c) ? c : null;
}
