// The exhibition block (event builder EV-58, EV-k3a; migration 0296): stands judged with the
// organiser's rubric and a people's choice vote. The judge's score form is checked on the phone
// before the database checks it again; the results are ranked here for showing.
import {
  DEFAULT_DOCUMENTS,
  DEFAULT_MEDAL_BANDS,
  DOCUMENT_HAND_IN_LIMITS,
  type GoThroughRule,
  ROUND_LIMITS,
  type RoundLevel,
  type DocumentHandIn,
  wordCount,
  DOCUMENT_KINDS,
  DOCUMENT_LIMITS,
  type DocumentKind,
  type DocumentState,
  EXHIBITION_LIMITS,
  MEDAL_BANDS,
  type MedalBand,
  PROJECT_RUBRIC,
  type RubricMode
} from '../../../../packages/events/src/blocks';

export interface Criterion {
  id: string;
  name: string;
  max_points: number;
  /** The criterion's weight with the project rubric on (EV-88), or null. */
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
  judges: number | null;
  votes: number | null;
  /** The final mark as a percentage (EV-88), shown like the mark (and to head judges). */
  final?: number | null;
  /** To head judges only: the judges' mark and the moderated one, as percentages. */
  computed?: number | null;
  moderated?: number | null;
  /** The stand's medal band once results show (EV-87), or null. */
  band: MedalBand | null;
  /** The signed-in judge's own scores, criterion id to points. */
  my_scores: Record<string, number> | null;
  /** To the organiser and judges with the checklist on (EV-89): document id to its tick. */
  docs?: Record<string, DocumentState> | null;
  /** Goes through to the next round (EV-SF-d1): once results show, to the organiser before. */
  goes?: boolean | null;
  /** To the organiser: chosen by hand rather than by the rule. */
  goes_set?: boolean | null;
  /** To the organiser and judges (EV-SF-c2): document id to its latest hand-in. */
  handed?: Record<string, HandedDocument> | null;
}
/** A document's latest hand-in before the event (EV-SF-c2; migration 0425). */
export interface HandedDocument {
  submission: string;
  version: number;
  at: string;
  /** The pages' keys the files service serves (photos that passed or were blurred). */
  pages: string[];
  /** The pages the learner sent (some may still be coming). */
  expected: number;
  abstract: string | null;
  words: number | null;
  declared: boolean | null;
}
/** A document on the event's checklist (EV-89): a listed kind, or the organiser's own name. */
export interface EventDocument {
  id: string;
  kind: DocumentKind | null;
  name: string | null;
  where_needed: boolean;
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
  /** The project rubric (EV-88): on, how the final mark is worked out, locked by the head judge. */
  rubric_on?: boolean;
  rubric_mode?: RubricMode;
  locked?: boolean;
  /** The signed-in adult is a head judge here (moderates and locks). */
  can_moderate?: boolean;
  /** Levels that feed the next one (EV-90, EV-SF-d1): the round and how projects go through. */
  round_on?: boolean;
  round_level?: RoundLevel | null;
  go_through?: GoThroughRule | null;
  /** The document checklist (EV-89): on, and the documents each project brings. */
  docs_on?: boolean;
  documents?: EventDocument[];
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

/** What a stand is ranked by: its final mark when there is one (EV-88), else its mark. */
const rankMark = (s: Stand): number | null =>
  s.final !== undefined && s.final !== null ? Number(s.final) : s.mark;

/**
 * Stands by final mark (or mark), highest first, each with its place (stands with equal marks
 * share one).
 */
export function ranked(stands: readonly Stand[]): { stand: Stand; place: number }[] {
  const sorted = [...stands]
    .filter((s) => s.mark !== null && rankMark(s) !== null && (s.judges ?? 0) > 0)
    .sort((a, b) => (rankMark(b) ?? 0) - (rankMark(a) ?? 0) || a.name.localeCompare(b.name));
  return sorted.map((stand) => ({
    stand,
    place: sorted.findIndex((x) => rankMark(x) === rankMark(stand)) + 1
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

/**
 * The project rubric template's criteria to save (EV-88), named in the reader's language by
 * `name(key)`.
 */
export const rubricTemplate = (name: (key: string) => string) =>
  PROJECT_RUBRIC.map((c) => ({
    name: name(`comp_rub_c_${c.key}`),
    max_points: c.max_points,
    weight: c.weight
  }));

/** Whether every criterion has a weight, so marks are weighted. */
export const weighted = (criteria: readonly Criterion[]): boolean =>
  criteria.length > 0 && criteria.every((c) => typeof c.weight === 'number');

/** A typed weight, 1 to 100, or null (blank takes the weight away); undefined when it's wrong. */
export function weightPayload(typed: string | number | null): number | null | undefined {
  const v = String(typed ?? '').trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : undefined;
}

/** A typed moderated mark, 0 to 100 with at most two decimals, or null when it's wrong. */
export function moderationPayload(typed: string | number | null): number | null {
  const v = String(typed ?? '').trim();
  if (v === '' || !/^\d{1,3}([.,]\d{1,2})?$/.test(v)) return null;
  const n = Number(v.replace(',', '.'));
  return n >= 0 && n <= 100 ? n : null;
}

/** A percentage for showing: up to one decimal. */
export const percent = (n: number | null | undefined): string =>
  n === null || n === undefined ? '' : `${Math.round(Number(n) * 10) / 10}%`;

// --- The document checklist (EV-89, EV-SF-c1; migration 0421)

/** A row of the checklist form: a listed kind or an own name, and whether only where needed. */
export interface DocumentRow {
  kind: DocumentKind | null;
  name: string;
  on: boolean;
  where_needed: boolean;
}

/** The checklist form: every listed kind (the event's choice, or the defaults), then own ones. */
export function documentForm(docs: readonly EventDocument[]): DocumentRow[] {
  const listed = DOCUMENT_KINDS.map((kind) => {
    const mine = docs.find((d) => d.kind === kind);
    const start = DEFAULT_DOCUMENTS.find((d) => d.kind === kind)?.where_needed ?? false;
    return {
      kind,
      name: '',
      on: docs.length === 0 || !!mine,
      where_needed: mine ? mine.where_needed : start
    };
  });
  const own = docs
    .filter((d) => d.kind === null && d.name)
    .map((d) => ({ kind: null, name: d.name ?? '', on: true, where_needed: d.where_needed }));
  return [...listed, ...own];
}

/** The checklist to save, in order, or null when a name is wrong, repeated or there are too many. */
export function documentsPayload(
  form: readonly DocumentRow[]
):
  | ({ kind: DocumentKind; where_needed: boolean } | { name: string; where_needed: boolean })[]
  | null {
  const out: (
    { kind: DocumentKind; where_needed: boolean } | { name: string; where_needed: boolean }
  )[] = [];
  const seen = new Set<string>();
  for (const row of form) {
    if (!row.on) continue;
    if (row.kind) {
      if (seen.has(row.kind)) return null;
      seen.add(row.kind);
      out.push({ kind: row.kind, where_needed: row.where_needed });
      continue;
    }
    const name = row.name.trim();
    const key = `own:${name.toLowerCase()}`;
    if (name.length < DOCUMENT_LIMITS.nameMin || name.length > DOCUMENT_LIMITS.nameMax) return null;
    if (seen.has(key)) return null;
    seen.add(key);
    out.push({ name, where_needed: row.where_needed });
  }
  return out.length > DOCUMENT_LIMITS.documents ? null : out;
}

/** A document's words: the listed kind's, or the organiser's own name. */
export const documentName = (t: (key: string) => string, d: EventDocument): string =>
  d.kind ? t(`comp_doc_k_${d.kind}`) : (d.name ?? '');

/** A project's documents at a glance: how many are present, which are missing, how many unticked. */
export function documentSummary(
  docs: readonly EventDocument[],
  ticks: Record<string, DocumentState> | null | undefined
): { present: number; needed: number; missing: EventDocument[]; unchecked: number } {
  const of = ticks ?? {};
  const needed = docs.filter((d) => of[d.id] !== 'not_needed');
  return {
    present: needed.filter((d) => of[d.id] === 'present').length,
    needed: needed.length,
    missing: needed.filter((d) => of[d.id] === 'missing'),
    unchecked: needed.filter((d) => of[d.id] === undefined).length
  };
}

// --- Documents handed in before the event (EV-SF-c2; migration 0425)

/** A learner's own projects in an event, the documents and each one's latest hand-in. */
export interface MyProjectDocuments {
  id: string;
  name: string;
  open: boolean;
  closes_at: string;
  documents: (EventDocument & { way: DocumentHandIn })[];
  projects: {
    id: string;
    name: string;
    team: string | null;
    handed: Record<string, { version: number; at: string }>;
  }[];
}

/** What a hand-in for one document must hold before it is kept, or the reason it can't be. */
export function documentHandInProblem(
  way: DocumentHandIn,
  o: { pages: number; abstract: string; declared: boolean }
): 'pages' | 'words' | 'declare' | 'on_the_day' | null {
  if (way === 'on_the_day') return 'on_the_day';
  if (way === 'pages')
    return o.pages >= 1 && o.pages <= DOCUMENT_HAND_IN_LIMITS.pages ? null : 'pages';
  if (way === 'declaration') return o.declared ? null : 'declare';
  const words = wordCount(o.abstract);
  return words >= 1 &&
    words <= DOCUMENT_HAND_IN_LIMITS.words &&
    o.abstract.trim().length <= DOCUMENT_HAND_IN_LIMITS.letters
    ? null
    : 'words';
}

// --- Levels that feed the next one (EV-90, EV-SF-d1; migration 0426)

/** The round form: the level, and the rule as typed (bands ticked, or the top N). */
export interface RoundForm {
  level: RoundLevel | '';
  by: 'none' | 'band' | 'top';
  bands: Record<MedalBand, boolean>;
  top: string;
}

export function roundForm(
  level: RoundLevel | null | undefined,
  rule: GoThroughRule | null | undefined
): RoundForm {
  const bands = Object.fromEntries(MEDAL_BANDS.map((b) => [b, false])) as Record<
    MedalBand,
    boolean
  >;
  if (rule?.by === 'band') for (const b of rule.bands) bands[b] = true;
  return {
    level: level ?? '',
    by: rule?.by ?? 'none',
    bands,
    top: rule?.by === 'top' ? String(rule.n) : ''
  };
}

/** The round to save, or undefined when the rule is wrong (no band ticked, N not 1 to 100). */
export function roundPayload(
  f: RoundForm
): { level: RoundLevel | null; rule: GoThroughRule | null } | undefined {
  const level = f.level || null;
  if (f.by === 'none') return { level, rule: null };
  if (f.by === 'band') {
    const bands = MEDAL_BANDS.filter((b) => f.bands[b]);
    return bands.length ? { level, rule: { by: 'band', bands } } : undefined;
  }
  const n = Number(f.top);
  return Number.isInteger(n) && n >= 1 && n <= ROUND_LIMITS.top
    ? { level, rule: { by: 'top', n } }
    : undefined;
}
export { documentHandIn, ROUND_LEVELS, wordCount } from '../../../../packages/events/src/blocks';
