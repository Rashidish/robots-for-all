// Competitions CPT-4d (spec CP-24 to CP-27): judging sessions, judges' rubrics and notes, the
// head judges' deliberation and awards beyond placings. Shapes what the database sends
// (competition_judging, competition_deliberation, migration 0055) for the screens.

export const AWARD_KINDS = [
  'teamwork',
  'design',
  'code',
  'rising_star',
  'problem_solver',
  'judges',
  'own'
] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];
export const CRITERIA = ['works', 'design', 'explain', 'teamwork'] as const;
export type Criterion = (typeof CRITERIA)[number];
/** Each listed award's usual criteria, as the form's starting choice. */
export const AWARD_CRITERIA: Record<AwardKind, Criterion[]> = {
  teamwork: ['teamwork'],
  design: ['design'],
  code: ['works', 'explain'],
  rising_star: ['works', 'design', 'explain', 'teamwork'],
  problem_solver: ['works', 'explain'],
  judges: ['works', 'design', 'explain', 'teamwork'],
  own: ['design']
};
/** Totals this far apart (out of 20) are flagged for the head judges, as in CP-8. */
export const SPREAD_FLAG = 5;

type T = (key: string) => string;
/** An award's name: the organiser's own, or the listed award's words. */
export const awardLabel = (
  t: T,
  kind: string | null | undefined,
  name: string | null | undefined
) => (kind ? (name ?? t(`comp_award_${kind}`)) : null);

/** A competition certificate's title: an award, else the place (1st to 3rd) or took part. */
export function certTitle(
  t: T,
  r: { place: number | null; award_kind?: string | null; award_name?: string | null }
): string {
  const award = awardLabel(t, r.award_kind, r.award_name);
  if (award) return `${t('comp_cert_award')}: ${award}`;
  return t(`comp_cert_${['took_part', 'first', 'second', 'third'][r.place ?? 0] ?? 'took_part'}`);
}

const BANDS = ['gold', 'silver', 'bronze', 'commended'];
/** A science fair project's medal band on its certificate (EV-87, EV-SF-b3), or null. */
export const certBand = (t: T, band: string | null | undefined): string | null =>
  band && BANDS.includes(band) ? t(`comp_cert_band_${band}`) : null;

export interface Panel {
  id: string;
  name: string;
  room: string | null;
  judges: { user: string; name: string }[];
}
export interface Interview {
  panel: string;
  slot: number;
  team: string;
  name: string;
  starts_at: string;
}
export interface Award {
  id: string;
  kind: AwardKind;
  name: string | null;
  criteria: Criterion[];
  team: string | null;
}
export interface Rubric {
  works: number;
  design: number;
  explain: number;
  teamwork: number;
}
export interface Note {
  team: string;
  rubric: Rubric;
  notes: string | null;
  strengths: string | null;
  next_step: string | null;
}
export interface Judging {
  minutes: number;
  head: boolean;
  organiser: boolean;
  confirmed: boolean;
  my_panel: string | null;
  panels: Panel[];
  judges: { user: string; name: string; panel: string | null }[];
  interviews: Interview[];
  teams: { id: string; name: string }[];
  awards: Award[];
  mine: Note[];
}
export interface DeliberationRow {
  team_id: string;
  team: string;
  judge: string;
  panel: string | null;
  works: number;
  design: number;
  explain: number;
  teamwork: number;
  total: number;
  spread: number;
  notes: string | null;
  strengths: string | null;
  next_step: string | null;
}

/** A judge's interviews: their panel's slots in time order (every slot without a panel). */
export const myInterviews = (j: Judging): Interview[] =>
  j.interviews
    .filter((i) => j.my_panel === null || i.panel === j.my_panel)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

export interface TeamSummary {
  team_id: string;
  team: string;
  judges: number;
  /** Average per criterion over the judges who scored the team. */
  average: Rubric;
  spread: number;
  flagged: boolean;
}

/** One line per team: the judges' average per criterion and whether they are far apart. */
export function summarise(rows: readonly DeliberationRow[]): TeamSummary[] {
  const by = new Map<string, DeliberationRow[]>();
  for (const r of rows) by.set(r.team_id, [...(by.get(r.team_id) ?? []), r]);
  return [...by.values()].map((rs) => {
    const first = rs[0] as DeliberationRow;
    const avg = (k: Criterion) =>
      Math.round((rs.reduce((n, r) => n + r[k], 0) / rs.length) * 10) / 10;
    return {
      team_id: first.team_id,
      team: first.team,
      judges: rs.length,
      average: {
        works: avg('works'),
        design: avg('design'),
        explain: avg('explain'),
        teamwork: avg('teamwork')
      },
      spread: first.spread,
      flagged: first.spread >= SPREAD_FLAG
    };
  });
}

/** Teams ranked for an award: the sum of the averages of its criteria, highest first. */
export function rankFor(
  teams: readonly TeamSummary[],
  criteria: readonly Criterion[]
): TeamSummary[] {
  const score = (s: TeamSummary) => criteria.reduce((n, k) => n + s.average[k], 0);
  return [...teams].sort((a, b) => score(b) - score(a) || a.team.localeCompare(b.team));
}

export const NOTES_STORE = 'rfa-judge-notes-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Kept {
  competition: string;
  note: Note;
}
function read(store: Store | undefined): Kept[] {
  try {
    const raw = store?.getItem(NOTES_STORE);
    return raw ? (JSON.parse(raw) as Kept[]) : [];
  } catch {
    return [];
  }
}
function write(store: Store | undefined, value: Kept[]): boolean {
  try {
    store?.setItem(NOTES_STORE, JSON.stringify(value));
    return store !== undefined;
  } catch {
    return false;
  }
}
/** Notes waiting to be sent from this phone. */
export const waitingNotes = (store: Store | undefined, competition: string): Note[] =>
  read(store)
    .filter((k) => k.competition === competition)
    .map((k) => k.note);
export const keepNote = (store: Store | undefined, competition: string, note: Note): boolean =>
  write(store, [
    ...read(store).filter((k) => !(k.competition === competition && k.note.team === note.team)),
    { competition, note }
  ]);
export const dropNote = (store: Store | undefined, competition: string, team: string): boolean =>
  write(
    store,
    read(store).filter((k) => !(k.competition === competition && k.note.team === team))
  );
