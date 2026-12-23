// The exhibition block (event builder EV-58, EV-k3a; migration 0296): stands judged with the
// organiser's rubric and a people's choice vote. The judge's score form is checked on the phone
// before the database checks it again; the results are ranked here for showing.
import {
  DEFAULT_MEDAL_BANDS,
  EXHIBITION_LIMITS,
  MEDAL_KINDS,
  MEDAL_LIMITS,
  type MedalKind
} from '../../../../packages/events/src/blocks';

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
  /** With medal bands (EV-SF-a): the mark as a percentage (not with bands only) and its band. */
  percent?: number | null;
  /** The band's index in `medals.bands`, from 0; null when below every band or not judged. */
  band?: number | null;
}
export interface MedalBand {
  kind: MedalKind;
  name: string | null;
  min: number;
}
export interface Medals {
  bands: MedalBand[];
  bands_only: boolean;
  custom: boolean;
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
  /** The medal bands, when their block's module is on for the event (EV-SF-a). */
  medals?: Medals | null;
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

// --- Medal bands (EV-SF-a, EV-87; migration 0404)

type T = (key: string) => string;
export { DEFAULT_MEDAL_BANDS, MEDAL_KINDS, MEDAL_LIMITS };

/** A band's name: the organiser's own, else the listed band's words. */
export const bandLabel = (t: T, b: MedalBand): string =>
  b.kind === 'own' ? (b.name ?? '') : t(`comp_medal_${b.kind}`);

/** The band a percentage falls in (index from 0, bands highest first), or null below them all. */
export function bandIndex(bands: readonly MedalBand[], percent: number | null): number | null {
  if (percent === null) return null;
  const i = bands.findIndex((b) => percent >= b.min);
  return i < 0 ? null : i;
}

/** The organiser's form: each band's kind, own name and lowest mark as typed. */
export interface BandRow {
  kind: MedalKind;
  name: string;
  min: string | number;
}
export const bandRows = (bands: readonly MedalBand[]): BandRow[] =>
  bands.map((b) => ({ kind: b.kind, name: b.name ?? '', min: String(b.min) }));

/**
 * The typed bands for set_medal_bands, or the key of what is wrong: one to six, each kind but
 * own once, own names 2 to 30 letters, whole lowest marks 0 to 100, each lower than the last.
 */
export function bandsPayload(rows: readonly BandRow[]): MedalBand[] | { error: string } {
  if (rows.length < 1 || rows.length > MEDAL_LIMITS.bands) return { error: 'comp_medal_bad_count' };
  const seen = new Set<string>();
  let prev = 101;
  const out: MedalBand[] = [];
  for (const r of rows) {
    if (!MEDAL_KINDS.includes(r.kind)) return { error: 'comp_medal_bad_kind' };
    if (r.kind !== 'own' && seen.has(r.kind)) return { error: 'comp_medal_bad_kind' };
    seen.add(r.kind);
    const name = r.name.trim();
    if (r.kind === 'own' && (name.length < 2 || name.length > MEDAL_LIMITS.name))
      return { error: 'comp_medal_bad_name' };
    const typed = String(r.min).trim();
    const min = Number(typed);
    if (typed === '' || !Number.isInteger(min) || min < 0 || min > 100)
      return { error: 'comp_medal_bad_min' };
    if (min >= prev) return { error: 'comp_medal_bad_order' };
    prev = min;
    out.push({ kind: r.kind, name: r.kind === 'own' ? name : null, min });
  }
  return out;
}

/** Judged stands grouped by band, highest band first; stands with no band come last. */
export function byBand(
  stands: readonly Stand[],
  bands: readonly MedalBand[]
): { band: MedalBand | null; stands: Stand[] }[] {
  const judged = stands.filter((s) => (s.judges ?? 0) > 0);
  const groups = bands.map((band, i) => ({
    band: band as MedalBand | null,
    stands: judged.filter((s) => s.band === i)
  }));
  const none = judged.filter((s) => s.band === null || s.band === undefined);
  return [...groups, { band: null, stands: none }].filter((g) => g.stands.length > 0);
}
