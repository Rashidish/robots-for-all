// Competitions CPT-3 (spec §3): a leaderboard as the page shows it. The database decides who may
// see it and which names are shown (competition_leaderboard); here rows are grouped by bracket,
// named ("Learner from <school>" when a parent hid the nickname, never an adult's name), and the
// last board seen is kept on the phone for looking at offline.
import { BRACKET_KEY } from './forms';

export interface BoardRow {
  bracket: string;
  no_fee: boolean;
  place: number;
  kind: 'team' | 'learner' | 'adult';
  /** Null when hidden by a parent, waiting for a check (teams) or an adult. */
  name: string | null;
  organisation: string | null;
  province: string | null;
  status: string;
  score: number | null;
  time_ms: number | null;
  mine: boolean;
  provisional: boolean;
  /** CPT-4: a judged run waiting for the head judge. */
  flagged?: boolean;
}

export interface KeptBoard {
  at: string;
  rows: BoardRow[];
}

export const BOARD_STORE = 'rfa-leaderboards-v1';
/** Boards kept on one phone. */
export const MAX_KEPT = 5;

const BRACKET_ORDER = ['R-3', '4-6', '7-9', 'teachers', 'adults'];

type Label = (key: string) => string;

/** What a row is called: a team or nickname, else "Learner from <school>" and the like. */
export function shownName(row: BoardRow, t: Label): string {
  if (row.name) return row.name;
  const from = {
    team: 'comp_board_team_from',
    learner: 'comp_board_learner_from',
    adult: 'comp_board_adult_from'
  }[row.kind];
  return row.organisation ? `${t(from)} ${row.organisation}` : t(`comp_board_${row.kind}`);
}

/** A run as words: time for a finished run, else "not finished"; points when there are any. */
export function runText(row: BoardRow, t: Label): string {
  const points = row.score === null ? null : `${row.score} ${t('comp_board_points')}`;
  if (row.status !== 'done')
    return [points, t('comp_board_not_finished')].filter(Boolean).join(' · ');
  // A showcase (CPT-4) has points and no time.
  const time = row.time_ms === null ? null : `${(row.time_ms / 1000).toFixed(1)} s`;
  return [points, time].filter(Boolean).join(' · ');
}

/** Rows grouped by bracket, in bracket order, each group by place. */
export function byBracket(rows: readonly BoardRow[]): { bracket: string; rows: BoardRow[] }[] {
  const groups = new Map<string, BoardRow[]>();
  for (const r of rows) groups.set(r.bracket, [...(groups.get(r.bracket) ?? []), r]);
  return [...groups.entries()]
    .sort(([a], [b]) => BRACKET_ORDER.indexOf(a) - BRACKET_ORDER.indexOf(b))
    .map(([bracket, list]) => ({ bracket, rows: list.sort((a, b) => a.place - b.place) }));
}

export const bracketKey = (bracket: string): string =>
  (BRACKET_KEY as Record<string, string>)[bracket] ?? bracket;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function readAll(store: Store | undefined): Record<string, KeptBoard> {
  try {
    const raw = store?.getItem(BOARD_STORE);
    return raw ? (JSON.parse(raw) as Record<string, KeptBoard>) : {};
  } catch {
    return {};
  }
}

export const keptBoard = (store: Store | undefined, id: string): KeptBoard | null =>
  readAll(store)[id] ?? null;

/** Keeps a board (the newest few) for looking at offline. Rows marked "mine" stay unmarked. */
export function keepBoard(store: Store | undefined, id: string, rows: BoardRow[], at: Date): void {
  const kept = Object.entries(readAll(store))
    .filter(([key]) => key !== id)
    .sort(([, a], [, b]) => b.at.localeCompare(a.at))
    .slice(0, MAX_KEPT - 1);
  const next = Object.fromEntries([
    [id, { at: at.toISOString(), rows: rows.map((r) => ({ ...r, mine: false })) }],
    ...kept
  ]);
  try {
    store?.setItem(BOARD_STORE, JSON.stringify(next));
  } catch {
    // full or blocked: the board just isn't kept
  }
}
