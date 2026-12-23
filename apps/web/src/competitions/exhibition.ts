// The exhibition block (event builder EV-58, EV-k3a; migration 0296): stands judged with the
// organiser's rubric and a people's choice vote. The judge's score form is checked on the phone
// before the database checks it again; the results are ranked here for showing.
import {
  DEFAULT_MEDAL_BANDS,
  EXHIBITION_LIMITS,
  MEDAL_BANDS,
  type MedalBand,
  PROJECT_RUBRIC
} from '../../../../packages/events/src/blocks';

export interface Criterion {
  id: string;
  name: string;
  max_points: number;
  /** Its weight with the project rubric on (EV-88; its points when unset), else null. */
  weight?: number | null;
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
  /** The final mark as a percentage (EV-88): the moderated mark, else the (weighted) average. */
  percent?: number | null;
  /** For the organiser and chief judge: the judges' average and the moderated mark (EV-88). */
  average?: number | null;
  moderated?: number | null;
  judges: number | null;
  votes: number | null;
  /** The stand's medal band once results show (EV-87), or null. */
  band: MedalBand | null;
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
  /** Whether medal bands are switched on for this event (EV-87). */
  bands_on: boolean;
  /** The event's bands, highest first (none when it has no bands). */
  bands: Band[];
  /** Results show bands only: the marks go to the organiser alone. */
  bands_only: boolean;
  /** The project judging rubric is on (EV-88): weights, the chief judge, the final mark. */
  rubric_on?: boolean;
  /** The chief judge has locked the results: no scores or marks change. */
  locked?: boolean;
  /** The caller is the chief judge (a head judge or the organiser) with the rubric on. */
  can_moderate?: boolean;
  criteria: Criterion[];
  stands: Stand[];
  teams: { id: string; name: string }[];
}
export interface Band {
  kind: MedalBand;
  min: number;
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

/** What a stand is ranked by: its final mark as a percentage, else its points (before EV-88). */
const rankMark = (s: Stand): number | null => s.percent ?? (s.judges ? s.mark : null);

/**
 * Stands by final mark, highest first, each with its place (stands with equal marks share one).
 * A stand with a moderated mark is ranked even when no judge scored it.
 */
export function ranked(stands: readonly Stand[]): { stand: Stand; place: number }[] {
  const sorted = [...stands]
    .filter((s) => s.mark !== null && rankMark(s) !== null)
    .sort((a, b) => (rankMark(b) ?? 0) - (rankMark(a) ?? 0) || a.name.localeCompare(b.name));
  return sorted.map((stand) => ({
    stand,
    place: sorted.findIndex((x) => rankMark(x) === rankMark(stand)) + 1
  }));
}

/** The reviewed project rubric (EV-88) with each criterion's name in the page's language. */
export const projectRubric = (t: (key: string) => string) =>
  PROJECT_RUBRIC.map((c) => ({
    name: t(`comp_exh_rubric_c_${c.key}`),
    max_points: c.max_points,
    weight: c.weight
  }));

/** A typed weight: 1 to 100, null when blank (its points), or undefined when out of range. */
export function weightPayload(typed: string | number | null): number | null | undefined {
  const s = String(typed ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : undefined;
}

/**
 * A typed moderated mark: 0 to 100 with at most one decimal, null when blank (back to the
 * average), or undefined when out of range (the database checks the same).
 */
export function moderationPayload(typed: string | number | null): number | null | undefined {
  const s = String(typed ?? '')
    .trim()
    .replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 100 && Math.round(n * 10) === n * 10 ? n : undefined;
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

/** The band form: each band on or off with its lowest percentage, the event's or the defaults. */
export function bandForm(bands: readonly Band[]): { kind: MedalBand; on: boolean; min: string }[] {
  return MEDAL_BANDS.map((kind) => {
    const mine = bands.find((b) => b.kind === kind);
    const start = DEFAULT_MEDAL_BANDS.find((b) => b.kind === kind)?.min ?? 50;
    return { kind, on: bands.length === 0 || !!mine, min: String(mine?.min ?? start) };
  });
}

/**
 * The bands to save from the form, highest first, or null when one is out of range or not lower
 * than the band before (the database checks the same).
 */
export function bandsPayload(
  form: readonly { kind: MedalBand; on: boolean; min: string | number }[]
): Band[] | null {
  const out: Band[] = [];
  for (const row of form) {
    if (!row.on) continue;
    const n = Number(String(row.min).trim());
    if (!Number.isInteger(n) || n < 1 || n > 100) return null;
    const before = out[out.length - 1];
    if (before && n >= before.min) return null;
    out.push({ kind: row.kind, min: n });
  }
  return out;
}

/** Stands with a band, grouped by band, highest first (for results shown as bands only). */
export function byBand(
  stands: readonly Stand[],
  bands: readonly Band[]
): { kind: MedalBand; stands: Stand[] }[] {
  return bands
    .map((b) => ({
      kind: b.kind,
      stands: stands.filter((s) => s.band === b.kind).sort((a, c) => a.name.localeCompare(c.name))
    }))
    .filter((g) => g.stands.length > 0);
}
