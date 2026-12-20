// The hackathon block (event builder EV-58, EV-k3e; migration 0300): the organiser's brief and
// hand-in window form, checked on the phone before the database checks it again, and the teacher's
// suggested split of a class into teams that each mix strengths (build, code, design, present).
import {
  HACKATHON_STRENGTHS,
  type HackathonStrength
} from '../../../../packages/events/src/blocks';
import { clock, dayOf, saTime } from './programme';

export { HACKATHON_STRENGTHS };
export interface HackLearner {
  id: string;
  nickname: string;
  strength: HackathonStrength | null;
  team: string | null;
}
export interface HackClass {
  id: string;
  name: string;
  learners: HackLearner[];
}
export interface Hackathon {
  id: string;
  name: string;
  on: boolean;
  can_edit: boolean;
  brief: string | null;
  opens_at: string | null;
  closes_at: string | null;
  event_opens_at: string;
  event_closes_at: string;
  hand_in_open: boolean;
  team_min: number;
  team_max: number;
  is_learner: boolean;
  my_strength: HackathonStrength | null;
  my_team: { id: string; name: string; handed_in: number } | null;
  handed_in_teams: number | null;
  teams: number | null;
  classes: HackClass[];
}

export const BRIEF_MAX = 1000;

/**
 * Splits the learners not yet in a team into teams of min to max, as few teams as the size allows,
 * dealing each strength round in turn so every team gets a mix (learners without a strength last).
 * Returns no teams when there are too few learners for even one.
 */
export function suggestTeams(
  learners: readonly HackLearner[],
  min: number,
  max: number
): HackLearner[][] {
  const free = learners.filter((l) => l.team === null);
  const lo = Math.max(1, min);
  const hi = Math.max(lo, max);
  if (free.length < lo) return [];
  let count = Math.ceil(free.length / hi);
  // Fewer teams if some would fall below the minimum.
  while (count > 1 && Math.floor(free.length / count) < lo) count -= 1;
  const order = [...HACKATHON_STRENGTHS, null] as const;
  const dealt = order.flatMap((s) =>
    free.filter((l) => l.strength === s).sort((a, b) => a.nickname.localeCompare(b.nickname))
  );
  const teams: HackLearner[][] = Array.from({ length: count }, () => []);
  dealt.forEach((l, i) => teams[i % count]?.push(l));
  // Anyone past the size of the last team (only when one team must take everyone) is left out.
  return teams.map((t) => t.slice(0, hi));
}

/** How many of each strength a team has, in the strengths' order (for the suggestion's line). */
export const strengthCounts = (team: readonly HackLearner[]): number[] =>
  HACKATHON_STRENGTHS.map((s) => team.filter((l) => l.strength === s).length);

export interface HackForm {
  brief: string;
  day_from: string;
  from: string;
  day_until: string;
  until: string;
}

export const formFromHackathon = (h: Hackathon): HackForm => ({
  brief: h.brief ?? '',
  day_from: h.opens_at ? dayOf(h.opens_at) : '',
  from: h.opens_at ? clock(h.opens_at) : '',
  day_until: h.closes_at ? dayOf(h.closes_at) : '',
  until: h.closes_at ? clock(h.closes_at) : ''
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What is wrong with the form, as label keys (empty when it can be saved). */
export function hackProblems(
  f: HackForm,
  h: Pick<Hackathon, 'event_opens_at' | 'event_closes_at'>
) {
  const out: string[] = [];
  if (f.brief.trim().length > BRIEF_MAX) out.push('comp_hack_problem_brief');
  const fields = [f.day_from, f.from, f.day_until, f.until];
  if (fields.every((x) => x === '')) return out;
  if (
    !DAY.test(f.day_from) ||
    !DAY.test(f.day_until) ||
    !TIME.test(f.from) ||
    !TIME.test(f.until)
  ) {
    out.push('comp_prog_problem_time');
    return out;
  }
  const opens = Date.parse(saTime(f.day_from, f.from));
  const closes = Date.parse(saTime(f.day_until, f.until));
  if (closes <= opens) out.push('comp_prog_problem_order');
  else if (opens < Date.parse(h.event_opens_at) || closes > Date.parse(h.event_closes_at))
    out.push('comp_hack_problem_dates');
  return out;
}

/** The form as the database's arguments. */
export function hackPayload(id: string, f: HackForm) {
  const none = [f.day_from, f.from, f.day_until, f.until].every((x) => x === '');
  return {
    p_comp: id,
    p_brief: f.brief.trim(),
    p_opens: none ? null : saTime(f.day_from, f.from),
    p_closes: none ? null : saTime(f.day_until, f.until)
  };
}
