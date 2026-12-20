// The exhibition block (event builder EV-58, EV-k3a; migration 0296): stands judged with the
// organiser's rubric and a people's choice vote. The judge's score form is checked on the phone
// before the database checks it again; the results are ranked here for showing.
import { EXHIBITION_LIMITS } from '../../../../packages/events/src/blocks';

export interface Criterion {
  id: string;
  name: string;
  max_points: number;
}
export interface Stand {
  id: string;
  name: string;
  place: string | null;
  about: string | null;
  team_id: string | null;
  team: string | null;
  /** Shown once published (to the organiser always). */
  mark: number | null;
  judges: number | null;
  votes: number | null;
  /** The signed-in judge's own scores, criterion id to points. */
  my_scores: Record<string, number> | null;
}
export interface Exhibition {
  id: string;
  name: string;
  on: boolean;
  can_edit: boolean;
  can_judge: boolean;
  voting_open: boolean;
  published: boolean;
  criteria: Criterion[];
  stands: Stand[];
  teams: { id: string; name: string }[];
}
export interface VotingPass {
  pass: string;
  label: string;
  team_id: string | null;
  stand: string | null;
}

/** The most a stand can get: the criteria's points added up. */
export const maxMark = (criteria: readonly Criterion[]): number =>
  criteria.reduce((sum, c) => sum + c.max_points, 0);

/** A judge's form, criterion id to what they typed. */
export const scoreForm = (s: Stand, criteria: readonly Criterion[]): Record<string, string> =>
  Object.fromEntries(
    criteria.map((c) => [c.id, s.my_scores?.[c.id] === undefined ? '' : String(s.my_scores[c.id])])
  );

/**
 * The typed scores as numbers (blanks left out), or null when one is out of its criterion's range.
 * A number field bound in Svelte holds a number once typed in, a string while blank.
 */
export function scorePayload(
  form: Record<string, string | number | null>,
  criteria: readonly Criterion[]
): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const c of criteria) {
    const typed = String(form[c.id] ?? '').trim();
    if (typed === '') continue;
    const n = Number(typed);
    if (!Number.isInteger(n) || n < 0 || n > c.max_points) return null;
    out[c.id] = n;
  }
  return out;
}

/** Stands by mark, highest first, each with its place (stands with equal marks share one). */
export function ranked(stands: readonly Stand[]): { stand: Stand; place: number }[] {
  const sorted = [...stands]
    .filter((s) => s.mark !== null && (s.judges ?? 0) > 0)
    .sort((a, b) => (b.mark ?? 0) - (a.mark ?? 0) || a.name.localeCompare(b.name));
  return sorted.map((stand) => ({
    stand,
    place: sorted.findIndex((x) => x.mark === stand.mark) + 1
  }));
}

/** The people's choice: the stands with the most votes (more than one on a tie), or none yet. */
export function peoplesChoice(stands: readonly Stand[]): Stand[] {
  const top = Math.max(0, ...stands.map((s) => s.votes ?? 0));
  return top === 0 ? [] : stands.filter((s) => (s.votes ?? 0) === top);
}

/** Whether a pass may vote for this stand (not its own team's). */
export const mayVoteFor = (p: VotingPass, s: Stand): boolean =>
  p.team_id === null || p.team_id !== s.team_id;

export const STAND_LIMITS = EXHIBITION_LIMITS;
