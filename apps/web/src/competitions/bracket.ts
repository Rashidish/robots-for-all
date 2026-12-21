// Competitions CPT-4c (docs/specs/competitions.md CP-20 to CP-22): match play. Shapes the bracket
// the database sends (competition_bracket, migration 0054) for the screens, and keeps a referee's
// results on the phone until the database has them (save_match_results), like the judge app.

export interface Match {
  id: string;
  stage: 'group' | 'knockout' | 'third';
  group: number | null;
  round: number;
  position: number;
  /** Team names (null: not known yet, or waiting for a moderator's check). */
  a: string | null;
  b: string | null;
  has_a: boolean;
  has_b: boolean;
  score_a: number | null;
  score_b: number | null;
  penalties_a: number;
  penalties_b: number;
  result: 'a' | 'b' | 'draw' | 'bye' | null;
  dq: 'a' | 'b' | null;
}
export interface TableRow {
  group: number;
  team: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  points: number;
  place: number;
}
export interface Bracket {
  groups: number;
  third_place: boolean;
  tiebreak: string[];
  tables: TableRow[];
  matches: Match[];
}

/** Group tables, one per group, in place order. */
export function groupTables(b: Bracket): { group: number; rows: TableRow[] }[] {
  const out = new Map<number, TableRow[]>();
  for (const r of b.tables) out.set(r.group, [...(out.get(r.group) ?? []), r]);
  return [...out.entries()]
    .sort(([x], [y]) => x - y)
    .map(([group, rows]) => ({ group, rows: rows.sort((x, y) => x.place - y.place) }));
}

/** Knockout rounds in order, each by position; the third-place match is apart. */
export function knockoutRounds(b: Bracket): { round: number; matches: Match[] }[] {
  const out = new Map<number, Match[]>();
  for (const m of b.matches.filter((x) => x.stage === 'knockout'))
    out.set(m.round, [...(out.get(m.round) ?? []), m]);
  return [...out.entries()]
    .sort(([x], [y]) => x - y)
    .map(([round, matches]) => ({
      round,
      matches: matches.sort((x, y) => x.position - y.position)
    }));
}

/** A round's words: the final, the semi-finals, the quarter-finals, else "round n". */
export function roundKey(round: number, rounds: number): { key: string; n?: number } {
  const fromEnd = rounds - round;
  if (fromEnd === 0) return { key: 'comp_match_final' };
  if (fromEnd === 1) return { key: 'comp_match_semi' };
  if (fromEnd === 2) return { key: 'comp_match_quarter' };
  return { key: 'comp_match_round', n: round };
}

/** Matches a referee can score now: both teams known, not a bye. */
export const readyMatches = (b: Bracket): Match[] =>
  b.matches.filter((m) => m.has_a && m.has_b && m.result !== 'bye');

/** The score line: "2 – 1", with "DQ" beside a disqualified side. */
export function scoreLine(m: Match): string {
  if (m.result === 'bye') return '';
  if (m.score_a === null || m.score_b === null) return m.result ? '' : '–';
  return `${m.score_a}${m.dq === 'a' ? ' DQ' : ''} – ${m.score_b}${m.dq === 'b' ? ' DQ' : ''}`;
}

/** What a referee sends for one match (CP-21). */
export interface MatchResult {
  match: string;
  competition: string;
  score_a: number;
  score_b: number;
  penalties_a: number;
  penalties_b: number;
  result: 'a' | 'b' | 'draw';
  dq: 'a' | 'b' | null;
  dq_reason: string | null;
  scored_at: string;
  /** Why the database refused it, kept until the referee removes it. */
  problem?: string;
}

/** The result's own checks before it is kept: a winner in a knockout, a DQ'd team loses. */
export function resultProblem(r: MatchResult, stage: Match['stage']): string | null {
  if (r.result === 'draw' && stage !== 'group') return 'comp_match_need_winner';
  if (r.dq && r.result !== (r.dq === 'a' ? 'b' : 'a')) return 'comp_match_dq_loses';
  if (r.dq && (r.dq_reason ?? '').trim().length < 3) return 'comp_match_dq_reason';
  return null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const RESULTS_STORE = 'rfa-referee-outbox-v1';
export const BRACKETS_STORE = 'rfa-referee-brackets-v1';
function read<T>(store: Store | undefined, key: string, empty: T): T {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : empty;
  } catch {
    return empty;
  }
}
function write(store: Store | undefined, key: string, value: unknown): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return store !== undefined;
  } catch {
    return false;
  }
}
export const waitingResults = (store: Store | undefined): MatchResult[] =>
  read<MatchResult[]>(store, RESULTS_STORE, []);
/** Keeps a result to send (a newer one for the same match replaces it); false if it can't. */
export const keepResult = (store: Store | undefined, r: MatchResult): boolean =>
  write(store, RESULTS_STORE, [...waitingResults(store).filter((x) => x.match !== r.match), r]);
export const dropResult = (store: Store | undefined, match: string): boolean =>
  write(
    store,
    RESULTS_STORE,
    waitingResults(store).filter((x) => x.match !== match)
  );
export const keptBracket = (store: Store | undefined, id: string): Bracket | null =>
  read<Record<string, Bracket>>(store, BRACKETS_STORE, {})[id] ?? null;
export function keepBracket(store: Store | undefined, id: string, b: Bracket): void {
  write(store, BRACKETS_STORE, {
    ...read<Record<string, Bracket>>(store, BRACKETS_STORE, {}),
    [id]: b
  });
}

/**
 * Sends the waiting results one by one: sent ones leave the phone; a refused one keeps its reason
 * and the rest still go. Returns how many were sent; stops at the first network failure.
 */
export async function sendResults(
  store: Store | undefined,
  send: (r: Omit<MatchResult, 'problem' | 'competition'>) => Promise<void>,
  refused: (err: unknown) => string | null
): Promise<number> {
  let sent = 0;
  for (const r of waitingResults(store)) {
    if (r.problem) continue;
    const body: Partial<MatchResult> = { ...r };
    delete body.problem;
    delete body.competition;
    try {
      await send(body as Omit<MatchResult, 'problem' | 'competition'>);
      dropResult(store, r.match);
      sent += 1;
    } catch (err) {
      const why = refused(err);
      if (why === null) break; // offline: try again later
      keepResult(store, { ...r, problem: why });
    }
  }
  return sent;
}

/** The knockout's champion: the final's winner, once it is played (big screen CI §2). */
export function champion(b: Bracket): string | null {
  const rounds = knockoutRounds(b);
  const final = rounds[rounds.length - 1]?.matches[0];
  if (!final || rounds[rounds.length - 1]?.matches.length !== 1) return null;
  if (final.result === 'a') return final.a;
  if (final.result === 'b') return final.b;
  return null;
}

/** The match's winner, when there is one. */
export function winnerOf(m: Match): string | null {
  if (m.result === 'a') return m.a;
  if (m.result === 'b') return m.b;
  if (m.result === 'bye') return m.a ?? m.b;
  return null;
}
